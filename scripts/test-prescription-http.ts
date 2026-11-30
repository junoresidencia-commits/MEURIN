/**
 * HTTP: receita persiste no prontuário e identifica os remédios.
 * Uso: DEMO_URL=http://127.0.0.1:3000 npx tsx scripts/test-prescription-http.ts
 */
import assert from "node:assert/strict";

const BASE = process.env.DEMO_URL || "http://127.0.0.1:3000";

function cookieJar() {
  let cookie = "";
  return {
    header() { return cookie; },
    absorb(res: Response) {
      const raw = res.headers.getSetCookie?.() || [];
      const next = raw.map((c) => c.split(";")[0]).filter(Boolean);
      if (next.length) cookie = [...new Set([...cookie.split("; ").filter(Boolean), ...next])].join("; ");
    },
  };
}

async function req(jar: ReturnType<typeof cookieJar>, pathName: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${pathName}`, {
    ...init,
    headers: { "Content-Type": "application/json; charset=utf-8", cookie: jar.header(), ...(init?.headers || {}) },
  });
  jar.absorb(res);
  const json = await res.json().catch(() => ({}));
  return { res, json };
}

async function waitReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch { /* boot */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Servidor não respondeu em ${BASE}`);
}

async function main() {
  await waitReady();
  const stamp = Date.now().toString(36);
  const doctor = cookieJar();
  const login = await req(doctor, "/api/auth", { method: "POST", body: JSON.stringify({ email: "carlos@meurim.com", password: "medico123" }) });
  assert.equal(login.res.status, 200, JSON.stringify(login.json));

  const uniqueName = `Helena Receita ${stamp}`;
  const email = `helena.receita.${stamp}@meurim.com`;
  const created = await req(doctor, "/api/doctor/patients", {
    method: "POST",
    body: JSON.stringify({
      name: uniqueName,
      email,
      birthdate: "1968-03-12",
      sex: "feminino",
      force: true,
    }),
  });
  assert.ok([200, 201].includes(created.res.status), JSON.stringify(created.json));
  const patientKey = String(created.json.patient?.email || created.json.email || email);

  const body = [
    "Losartana 50 mg",
    "1 comprimido(s) — via Oral — 1x ao dia — Uso contínuo",
    "Quantidade: 30 comprimido(s)",
    "",
    "Dapagliflozina 10 mg",
    "1 comprimido(s) — via Oral — 1x ao dia — Uso contínuo",
    "Quantidade: 30 comprimido(s)",
  ].join("\n");

  const gen = await req(doctor, "/api/documents/generate", {
    method: "POST",
    body: JSON.stringify({
      patientKey,
      type: "receita",
      title: "Receita",
      content: body,
      preview: false,
    }),
  });
  assert.ok([200, 201].includes(gen.res.status), JSON.stringify(gen.json));
  assert.ok(gen.json.id, "documento gerado tem id");
  assert.ok(Array.isArray(gen.json.meds) && gen.json.meds.some((m: string) => /losartana/i.test(m)), JSON.stringify(gen.json.meds));
  assert.ok(gen.json.meds.some((m: string) => /dapagliflozina/i.test(m)));

  const chart = await req(doctor, `/api/doctor/patients/${encodeURIComponent(patientKey)}`);
  assert.equal(chart.res.status, 200, JSON.stringify(chart.json));
  const docs = chart.json.documents || [];
  const saved = docs.find((d: { id: string }) => d.id === gen.json.id);
  assert.ok(saved, "receita continua no prontuário depois de gerar");
  assert.match(String(saved.body || ""), /Losartana/);

  const profile = await req(doctor, `/api/doctor/patients/${encodeURIComponent(patientKey)}/profile`);
  assert.equal(profile.res.status, 200);
  const medsText = String(profile.json.profile?.medicamentos_em_uso || "");
  assert.match(medsText, /Losartana/);
  assert.match(medsText, /Dapagliflozina/);

  const avulsoLinked = await fetch(`${BASE}/api/documents/avulso`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", cookie: doctor.header() },
    body: JSON.stringify({
      type: "receita",
      title: "Receita médica",
      content: "Atorvastatina 40 mg\n1 comprimido(s) — via Oral — 1x ao dia — Uso contínuo",
      patientName: uniqueName,
      letterheadId: "",
    }),
  });
  assert.equal(avulsoLinked.status, 200, await avulsoLinked.text().then((t) => t.slice(0, 180)));
  assert.equal(avulsoLinked.headers.get("content-type"), "application/pdf");
  const avulsoId = avulsoLinked.headers.get("x-meurim-document-id");
  assert.ok(avulsoId, "avulso grava id");
  assert.equal(avulsoLinked.headers.get("x-meurim-linked"), "1", "nome único vincula ao prontuário");

  const chart2 = await req(doctor, `/api/doctor/patients/${encodeURIComponent(patientKey)}`);
  const docs2 = chart2.json.documents || [];
  assert.ok(docs2.some((d: { id: string }) => d.id === avulsoId), "avulso vinculado aparece no prontuário");
  const profile2 = await req(doctor, `/api/doctor/patients/${encodeURIComponent(patientKey)}/profile`);
  assert.match(String(profile2.json.profile?.medicamentos_em_uso || ""), /Atorvastatina/);

  const avulsoLoose = await fetch(`${BASE}/api/documents/avulso`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", cookie: doctor.header() },
    body: JSON.stringify({
      type: "receita",
      title: "Receita médica",
      content: "Omeprazol 20 mg\n1 cápsula(s) — via Oral — 1x ao dia — 30 dias",
      patientName: "",
      letterheadId: "",
    }),
  });
  assert.equal(avulsoLoose.status, 200);
  const looseId = avulsoLoose.headers.get("x-meurim-document-id");
  assert.ok(looseId);
  assert.equal(avulsoLoose.headers.get("x-meurim-linked"), "0");

  const hist = await req(doctor, "/api/documents/avulso");
  assert.equal(hist.res.status, 200);
  const list = hist.json.documents || [];
  assert.ok(list.some((d: { id: string }) => d.id === looseId), "avulso sem paciente fica no histórico");
  assert.ok(list.some((d: { id: string }) => d.id === gen.json.id), "histórico inclui a receita do prontuário");
  const loose = list.find((d: { id: string }) => d.id === looseId);
  assert.ok(loose.meds?.some((m: string) => /omeprazol/i.test(m)), JSON.stringify(loose));

  const pdf = await fetch(`${BASE}/api/documents/${looseId}/pdf`, { headers: { cookie: doctor.header() } });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");

  console.log("test-prescription-http: ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
