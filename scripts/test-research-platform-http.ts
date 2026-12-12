/**
 * HTTP: plataforma de estudos (auditoria, catálogo, pergunta).
 * Uso: DEMO_URL=http://127.0.0.1:3000 npx tsx scripts/test-research-platform-http.ts
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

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
    headers: { "Content-Type": "application/json", cookie: jar.header(), ...(init?.headers || {}) },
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
  const me = await req(doctor, "/api/auth");
  const doctorId = String(me.json.doctor?.id || "");
  assert.ok(doctorId);

  const email = `plat.${stamp}@meurim.com`;
  const created = await req(doctor, "/api/doctor/patients", {
    method: "POST",
    body: JSON.stringify({
      name: "Maria Plataforma",
      email,
      birthdate: "1955-04-12",
      sex: "feminino",
      address: "Irecê - BA",
      medications: "Enalapril 10 mg",
      force: true,
    }),
  });
  assert.ok([200, 201].includes(created.res.status), JSON.stringify(created.json));
  const enc = encodeURIComponent(email);

  const labs = await req(doctor, `/api/doctor/patients/${enc}/labs`, {
    method: "POST",
    body: JSON.stringify({
      results: [
        { testKey: "creatinina", value: 2.1, measuredAt: "2024-03-08" },
        { testKey: "potassio", value: 5.9, measuredAt: "2024-03-08" },
        { testKey: "bicarbonato", value: 18, measuredAt: "2024-09-01" },
        { testKey: "pth", value: 120, measuredAt: "2024-09-01" },
      ],
    }),
  });
  assert.ok([200, 201].includes(labs.res.status), JSON.stringify(labs.json));

  await req(doctor, `/api/doctor/patients/${enc}/notes`, {
    method: "POST",
    body: JSON.stringify({
      chiefComplaint: "Encaminhamento",
      history: "HAS. Chegou com creatinina e potássio.",
      assessment: "DRC G3b. HBsAg negativo.",
      plan: "Solicitar PTH e bicarbonato.",
    }),
  });

  const visit = "2024-03-10T14:00:00.000Z";
  const dbPath = path.join(process.cwd(), "data", "db.json");
  const db = JSON.parse(await readFile(dbPath, "utf8"));
  db.bookings.push({
    id: randomUUID(),
    doctorId,
    patientName: "Maria Plataforma",
    patientEmail: email,
    patientPhone: "73999000000",
    patientCity: "Irecê",
    careReason: "pressa",
    slotStart: visit,
    slotEnd: new Date(new Date(visit).getTime() + 30 * 60_000).toISOString(),
    priceCents: 0,
    paymentMethod: "pix",
    status: "confirmed",
    meetingRoomId: randomUUID(),
    confirmationEmailSent: false,
    createdAt: visit,
    stage: "confirmada",
    locationName: "Clínica Centro",
  });
  await writeFile(dbPath, JSON.stringify(db, null, 2));

  const overview = await req(doctor, "/api/pesquisa/plataforma");
  assert.equal(overview.res.status, 200, JSON.stringify(overview.json));
  assert.ok(overview.json.total >= 1);
  assert.ok(Array.isArray(overview.json.studies));
  assert.equal(overview.json.studies.length, 6);

  const audit = await req(doctor, "/api/pesquisa/plataforma/auditoria");
  assert.equal(audit.res.status, 200, JSON.stringify(audit.json));
  const creat = (audit.json.windows.primeira.exams as Array<{ key: string; disponivel: number; nao_solicitado: number }>).find((e) => e.key === "creatinina");
  assert.ok(creat && creat.disponivel >= 1);
  assert.equal(creat?.nao_solicitado ?? -1, 0, "auditoria não marca ausência como não solicitado na amostra mínima");

  const k = await req(doctor, "/api/pesquisa/plataforma/potassio?anonymize=1");
  assert.equal(k.res.status, 200, JSON.stringify(k.json));
  assert.equal(k.json.catalog.id, "potassio");
  const k1 = (k.json.metrics as Array<{ key: string; n: number }>).find((m) => m.key === "k_1");
  assert.ok((k1?.n || 0) >= 1, "chegou com potássio");
  const hyper = (k.json.metrics as Array<{ key: string; denomLabel: string }>).find((m) => m.key === "hyper");
  assert.match(hyper?.denomLabel || "", /potássio medido/i);

  const chegada = await req(doctor, "/api/pesquisa/plataforma/chegada?anonymize=1");
  assert.equal(chegada.res.status, 200);
  const hco3Later = (chegada.json.patients as Array<Record<string, unknown>>).find((p) => String(p.municipio || "").toLowerCase().includes("irec"));
  assert.ok(hco3Later, "paciente de Irecê na chegada");

  const ask = await req(doctor, "/api/pesquisa/plataforma/pergunta", {
    method: "POST",
    body: JSON.stringify({ question: "Quantos pacientes chegaram à primeira consulta sem potássio, PTH ou avaliação de albuminúria?" }),
  });
  assert.equal(ask.res.status, 200, JSON.stringify(ask.json));
  assert.equal(ask.json.parsed.window, "primeira");
  assert.ok(ask.json.parsed.examsMissing.includes("potassio"));
  assert.ok(String(ask.json.caveat).toLowerCase().includes("preval"));

  const ask2 = await req(doctor, "/api/pesquisa/plataforma/pergunta", {
    method: "POST",
    body: JSON.stringify({ question: "Qual a frequência de bicarbonato reduzido nos pacientes com DRC G3 a G5?" }),
  });
  assert.equal(ask2.res.status, 200);
  assert.ok(ask2.json.parsed.findings.includes("hco3_baixo"));

  const unauth = await fetch(`${BASE}/api/pesquisa/plataforma`);
  assert.equal(unauth.status, 401);

  console.log("test-research-platform-http: ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
