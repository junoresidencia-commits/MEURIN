import "server-only";
import { listPatientsByDoctor, clinicalKey } from "./patients-store";
import { listBookingsForDoctor } from "./store";
import { getAllLabsByEmails, getDocumentsByEmails, getNotesByEmails } from "./patient-store";
import { getProfilesByDoctor } from "./clinical-profile-store";
import { extractFirstVisitRecord, type FirstVisitRecord } from "./first-visit-extract";
import { identityKey, pickFirstVisit, splitLabsAtVisit, textHasEas, textHasUsg } from "./first-visit";
import { aFromRac, canConfirmDrc, gFromEgfr, hasChronicReducedEgfr } from "./kdigo";
import { etiologiaLabel } from "./clinical-fields";
import {
  CATALOG_BY_ID,
  CATALOG_STUDIES,
  SAMPLE_CAVEAT,
  catalogStudyId,
  inIreceRegion,
  parseResearchQuestion,
  type CatalogStudyDef,
  type ParsedQuestion,
} from "./research-catalog";
import {
  HCO3_LOW,
  K_HYPER,
  K_HYPO,
  PTH_HIGH,
  classifyAllExams,
  classifyMedications,
  fracLabel,
  pct,
  potassiumFlag,
  potassiumNeedsReview,
  type ExamFinding,
  type LabLite,
  type MedClassHits,
  type ResearchExamStatus,
  type ResearchWindow,
} from "./research-exam-status";
import { exportGate } from "./research-governance-store";

function fromMap<T>(map: Map<string, T[]>, emails: string[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const em of emails) {
    for (const row of map.get(em) || []) {
      const id = String((row as { id?: string }).id || JSON.stringify(row));
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(row);
    }
  }
  return out;
}

function blobNotes(notes: { chiefComplaint?: string | null; history?: string | null; assessment?: string | null; plan?: string | null }[]): string {
  return notes.map((n) => [n.chiefComplaint, n.history, n.assessment, n.plan].filter(Boolean).join("\n")).join("\n");
}

function splitTextAtVisit(notes: { createdAt: string; doctorId: string; chiefComplaint?: string | null; history?: string | null; assessment?: string | null; plan?: string | null }[], visitAt: string, doctorId: string) {
  const t = new Date(visitAt).getTime() + 12 * 3600_000;
  const inW = notes.filter((n) => n.doctorId === doctorId && new Date(n.createdAt).getTime() <= t);
  const after = notes.filter((n) => n.doctorId === doctorId && new Date(n.createdAt).getTime() > t);
  return { textIn: blobNotes(inW), textAfter: blobNotes(after) };
}

function splitDocsAtVisit(docs: { title?: string | null; body?: string | null; createdAt: string }[], visitAt: string) {
  const t = new Date(visitAt).getTime() + 12 * 3600_000;
  const join = (arr: typeof docs) => arr.map((d) => `${d.title || ""}\n${d.body || ""}`).join("\n");
  return {
    inW: join(docs.filter((d) => new Date(d.createdAt).getTime() <= t)),
    after: join(docs.filter((d) => new Date(d.createdAt).getTime() > t)),
  };
}

export type PlatformPatient = {
  id: string;
  name: string;
  codigo?: string;
  visitAt: string | null;
  visitDate: string | null;
  certainty: string | null;
  municipio: string;
  inRegion: boolean;
  idade: number | null;
  sexo: string;
  firstVisit: FirstVisitRecord | null;
  examsFirst: ExamFinding[];
  examsFollow: ExamFinding[];
  hasChegada: boolean;
  dmChegada: boolean;
  hasAtual: string;
  dmAtual: string;
  drcRegistrado: string;
  drcLaboratorial: boolean;
  estagioG: string;
  categoriaA: string;
  etiologia: string;
  tfgeLatest: number | null;
  creatLatest: number | null;
  kFirst: number | null;
  kLatest: number | null;
  kHemolysis: boolean;
  hco3SerumLatest: number | null;
  hco3GasoLatest: number | null;
  pthLatest: number | null;
  meds: MedClassHits;
  insufficientFirst: boolean;
  insufficientFollow: boolean;
};

function finding(exams: ExamFinding[], key: string): ExamFinding | undefined {
  return exams.find((e) => e.key === key);
}

function numOf(exams: ExamFinding[], key: string): number | null {
  const f = finding(exams, key);
  return f?.status === "disponivel" && f.value != null ? f.value : null;
}

function available(exams: ExamFinding[], key: string): boolean {
  return finding(exams, key)?.status === "disponivel";
}

function latestVal(labs: LabLite[], keys: string[]): LabLite | null {
  const set = new Set(keys);
  let hit: LabLite | null = null;
  for (const l of labs) {
    if (!set.has(l.testKey) || !Number.isFinite(l.value)) continue;
    if (!hit || l.measuredAt > hit.measuredAt) hit = l;
  }
  return hit;
}

export async function buildPlatformSnapshot(doctorId: string): Promise<PlatformPatient[]> {
  const [patients, bookings, profiles] = await Promise.all([
    listPatientsByDoctor(doctorId),
    listBookingsForDoctor(doctorId),
    getProfilesByDoctor(doctorId),
  ]);
  const profileByKey = new Map(profiles.map((p) => [p.patientKey, p.data]));

  type Cand = {
    patientId: string;
    patientKey: string;
    identity: string;
    name: string;
    cpf?: string | null;
    birthdate?: string | null;
    ageYears?: number | null;
    ageReportedAt?: string | null;
    sex?: string | null;
    address?: string | null;
    diseases?: string | null;
    medications?: string | null;
    registeredAt?: string | null;
    emails: string[];
  };
  const byIdentity = new Map<string, Cand>();
  const push = (c: Cand) => {
    const prev = byIdentity.get(c.identity);
    if (!prev) {
      byIdentity.set(c.identity, c);
      return;
    }
    prev.emails = Array.from(new Set([...prev.emails, ...c.emails]));
    if (!prev.cpf && c.cpf) prev.cpf = c.cpf;
    if (!prev.address && c.address) prev.address = c.address;
    if (!prev.birthdate && c.birthdate) prev.birthdate = c.birthdate;
    if (!prev.sex && c.sex) prev.sex = c.sex;
    if (c.registeredAt && (!prev.registeredAt || c.registeredAt < prev.registeredAt)) prev.registeredAt = c.registeredAt;
  };

  for (const p of patients) {
    if (p.status === "archived") continue;
    const key = clinicalKey(p);
    push({
      patientId: p.id,
      patientKey: key,
      identity: identityKey(p.cpf, key),
      name: p.name,
      cpf: p.cpf,
      birthdate: p.birthdate,
      ageYears: p.ageYears,
      ageReportedAt: p.ageReportedAt,
      sex: p.sex,
      address: p.address,
      diseases: p.diseases,
      medications: p.medications,
      registeredAt: p.createdAt,
      emails: [key, p.email || ""].filter(Boolean),
    });
  }

  const allEmails = Array.from(new Set([...byIdentity.values()].flatMap((c) => c.emails.map((e) => e.toLowerCase().trim()).filter(Boolean))));
  const [notesMap, labsMap, docsMap] = await Promise.all([
    getNotesByEmails(allEmails),
    getAllLabsByEmails(allEmails),
    getDocumentsByEmails(allEmails),
  ]);

  const rows: PlatformPatient[] = [];
  for (const cand of byIdentity.values()) {
    const emails = Array.from(new Set(cand.emails.map((e) => e.toLowerCase().trim()).filter(Boolean)));
    const mineBookings = bookings.filter((b) => emails.includes((b.patientEmail || "").toLowerCase().trim()));
    const notes = fromMap(notesMap, emails);
    const labsRaw = fromMap(labsMap, emails);
    const docs = fromMap(docsMap, emails);
    const labs: LabLite[] = labsRaw.map((l) => ({
      testKey: l.testKey,
      value: l.value,
      unit: l.unit,
      measuredAt: l.measuredAt,
      origin: l.origin,
      referenceRange: l.referenceRange,
      meta: l.meta,
    }));

    const anchor = pickFirstVisit({
      bookings: mineBookings,
      notes,
      doctorId,
      registeredAt: cand.registeredAt,
    });

    const firstVisit = anchor
      ? extractFirstVisitRecord({
          patientId: cand.patientId,
          patientKey: cand.patientKey,
          identityKey: cand.identity,
          name: cand.name,
          birthdate: cand.birthdate,
          ageYears: cand.ageYears,
          ageReportedAt: cand.ageReportedAt,
          sex: cand.sex,
          address: cand.address,
          diseases: cand.diseases,
          medications: cand.medications,
          anchor,
          notes,
          labs,
          docs,
          doctorId,
        })
      : null;

    const visitAt = anchor?.visitAt || cand.registeredAt || new Date().toISOString();
    const { brought, after } = splitLabsAtVisit(labs, visitAt);
    const texts = splitTextAtVisit(notes, visitAt, doctorId);
    const docsSplit = splitDocsAtVisit(docs, visitAt);
    const easNote = textHasEas(texts.textIn);
    const usgNote = textHasUsg(texts.textIn) || /ultrasson|usg/i.test(docsSplit.inW);
    const easAll = textHasEas(`${texts.textIn}\n${texts.textAfter}`);
    const usgAll = textHasUsg(`${texts.textIn}\n${texts.textAfter}`) || /ultrasson|usg/i.test(`${docsSplit.inW}\n${docsSplit.after}`);

    const profile = profileByKey.get(cand.patientKey) || {};
    const examsFirst = classifyAllExams({
      window: "primeira",
      labsInWindow: brought,
      labsAfterWindow: after,
      textInWindow: texts.textIn,
      textAfter: texts.textAfter,
      docsInWindow: docsSplit.inW,
      docsAfter: docsSplit.after,
      easFromNote: easNote,
      usgFromArtifacts: usgNote,
      profileValue: null,
    });
    const examsFollow = classifyAllExams({
      window: "acompanhamento",
      labsInWindow: labs,
      labsAfterWindow: [],
      textInWindow: `${texts.textIn}\n${texts.textAfter}`,
      textAfter: "",
      docsInWindow: `${docsSplit.inW}\n${docsSplit.after}`,
      docsAfter: "",
      easFromNote: easAll,
      usgFromArtifacts: usgAll,
      profileValue: null,
    });

    const serologyKeys = ["hbsag", "anti_hbs", "anti_hcv", "anti_hiv"] as const;
    for (const k of serologyKeys) {
      const pv = String(profile[k] || "");
      const row = examsFollow.find((e) => e.key === k);
      if (row && row.status === "sem_informacao" && /^(positivo|negativo|indeterminado)$/i.test(pv)) {
        row.status = "disponivel";
        row.valueText = pv.toLowerCase();
        row.sourceKind = "perfil";
        row.evidence = "Campo estruturado do prontuário (registro atual).";
      }
    }

    const tfgeLatest = latestVal(labs, ["tfge", "tfge_cistatina"]);
    const creatLatest = latestVal(labs, ["creatinina"]);
    const racLatest = latestVal(labs, ["rac", "albuminuria_24h"]);
    const kLatest = latestVal(labs, ["potassio"]);
    const hco3Serum = latestVal(labs, ["bicarbonato", "co2_total"]);
    const hco3Gaso = latestVal(labs, ["hco3_gasometria"]);
    const pthLatest = latestVal(labs, ["pth"]);

    const estagioG =
      String(profile.estagio_g || "") ||
      firstVisit?.estagio_g ||
      (tfgeLatest ? gFromEgfr(tfgeLatest.value) : "") ||
      "";
    const categoriaA =
      String(profile.categoria_a || "") ||
      firstVisit?.categoria_a ||
      (racLatest ? aFromRac(racLatest.value) : "") ||
      "";
    const drcRegistrado = String(profile.drc || firstVisit?.drc || "desconhecido") || "desconhecido";
    const tfgeSeries = labs.filter((l) => l.testKey === "tfge" || l.testKey === "tfge_cistatina").map((l) => ({ value: l.value, at: l.measuredAt }));
    const drcLaboratorial = canConfirmDrc({
      mentionedDrc: drcRegistrado === "sim",
      g: estagioG,
      a: categoriaA,
      proteinuriaFita: String(profile.proteinuria_fita || ""),
      chronicReducedEgfr: hasChronicReducedEgfr(tfgeSeries),
    });

    const medsRaw = [String(profile.medicamentos_em_uso || ""), cand.medications || "", firstVisit?.medicamentos || ""].filter(Boolean).join("; ");
    const municipio = firstVisit?.municipio || cand.address || "";
    const comorbFirst = foldHas(firstVisit?.comorbidades || "");

    const insufficientFirst =
      !available(examsFirst, "creatinina") ||
      !(available(examsFirst, "eas") || available(examsFirst, "albuminuria") || available(examsFirst, "proteinuria"));
    const insufficientFollow =
      !available(examsFollow, "creatinina") ||
      !(available(examsFollow, "eas") || available(examsFollow, "albuminuria") || available(examsFollow, "proteinuria"));

    rows.push({
      id: cand.patientId,
      name: cand.name,
      visitAt: anchor?.visitAt || null,
      visitDate: firstVisit?.visitDate || null,
      certainty: firstVisit?.certainty || null,
      municipio,
      inRegion: inIreceRegion(municipio),
      idade: firstVisit?.idade ?? null,
      sexo: firstVisit?.sexo || "desconhecido",
      firstVisit,
      examsFirst,
      examsFollow,
      hasChegada: comorbFirst.has,
      dmChegada: comorbFirst.dm,
      hasAtual: String(profile.has || "desconhecido"),
      dmAtual: String(profile.dm || "desconhecido"),
      drcRegistrado,
      drcLaboratorial,
      estagioG: estagioG || "desconhecido",
      categoriaA: categoriaA || "desconhecido",
      etiologia: etiologiaLabel(String(profile.etiologia_principal || "")) || "desconhecido",
      tfgeLatest: tfgeLatest?.value ?? null,
      creatLatest: creatLatest?.value ?? null,
      kFirst: numOf(examsFirst, "potassio"),
      kLatest: kLatest?.value ?? null,
      kHemolysis: Boolean(kLatest && /hemol/i.test(`${kLatest.origin || ""} ${JSON.stringify(kLatest.meta || {})}`)),
      hco3SerumLatest: hco3Serum?.value ?? null,
      hco3GasoLatest: hco3Gaso?.value ?? null,
      pthLatest: pthLatest?.value ?? null,
      meds: classifyMedications(medsRaw),
      insufficientFirst,
      insufficientFollow,
    });
  }
  return rows;
}

function foldHas(comorb: string): { has: boolean; dm: boolean } {
  const f = comorb.toLowerCase();
  return { has: /\bhas\b|hipertens/.test(f), dm: /\bdm\b|diabet/.test(f) };
}

export type StatusCount = Record<ResearchExamStatus, number> & { label: string; key: string };

function countStatus(rows: PlatformPatient[], window: ResearchWindow, key: string): StatusCount {
  const examsOf = (p: PlatformPatient) => (window === "primeira" ? p.examsFirst : p.examsFollow);
  const out: StatusCount = {
    key,
    label: key,
    disponivel: 0,
    solicitado: 0,
    nao_solicitado: 0,
    sem_informacao: 0,
    nao_aplicavel: 0,
  };
  for (const p of rows) {
    const st = finding(examsOf(p), key)?.status || "sem_informacao";
    out[st] += 1;
    if (!out.label || out.label === key) out.label = finding(examsOf(p), key)?.label || key;
  }
  return out;
}

export type DenomMetric = {
  key: string;
  label: string;
  n: number;
  denom: number;
  denomLabel: string;
  pct: number;
  text: string;
};

function metric(key: string, label: string, n: number, denom: number, denomLabel: string): DenomMetric {
  return { key, label, n, denom, denomLabel, pct: pct(n, denom), text: fracLabel(n, denom, denomLabel) };
}

export type AuditBundle = {
  total: number;
  withFirstVisit: number;
  windows: {
    primeira: { exams: StatusCount[]; notes: string };
    acompanhamento: { exams: StatusCount[]; notes: string };
  };
  drc: { registradoSim: number; laboratorio: number; insuficiente: number };
  caveats: string[];
};

export function auditFromSnapshot(rows: PlatformPatient[]): AuditBundle {
  const examKeys = [
    "creatinina",
    "tfge",
    "eas",
    "albuminuria",
    "proteinuria",
    "potassio",
    "bicarbonato_serico",
    "gasometria",
    "calcio",
    "fosforo",
    "pth",
    "hbsag",
    "anti_hbs",
    "anti_hcv",
    "anti_hiv",
    "usg_renal",
  ];
  const primeira = examKeys.map((k) => countStatus(rows, "primeira", k));
  const acompanhamento = examKeys.map((k) => countStatus(rows, "acompanhamento", k));
  const registradoSim = rows.filter((r) => r.drcRegistrado === "sim").length;
  const laboratorio = rows.filter((r) => r.drcLaboratorial).length;
  const insuficiente = rows.filter((r) => r.drcRegistrado !== "sim" && !r.drcLaboratorial).length;
  return {
    total: rows.length,
    withFirstVisit: rows.filter((r) => r.firstVisit).length,
    windows: {
      primeira: {
        exams: primeira,
        notes: "Somente dados com data até a primeira consulta. Exames de retorno não entram como “disponível na chegada”.",
      },
      acompanhamento: {
        exams: acompanhamento,
        notes: "Inclui exames e evoluções posteriores. Se o paciente chegou sem creatinina e fez no retorno, conta aqui.",
      },
    },
    drc: { registradoSim, laboratorio, insuficiente },
    caveats: [
      SAMPLE_CAVEAT,
      "Diagnóstico de DRC “registrado” vem do prontuário. “Laboratorialmente compatível” não confirma o diagnóstico sozinho.",
      "Exame sem registro ≠ exame não solicitado.",
    ],
  };
}

export type Eligibility = {
  eligible: boolean;
  reasons: string[];
  insufficient: boolean;
};

function eligibilityFor(def: CatalogStudyDef, p: PlatformPatient, opts: { regionOnly?: boolean }): Eligibility {
  const reasons: string[] = [];
  if (opts.regionOnly && !p.inRegion) reasons.push("Município fora do recorte Irecê e região (ou sem município).");
  if (def.window === "primeira" && !p.firstVisit) reasons.push("Sem âncora de primeira consulta.");
  if (def.id === "drc") {
    /* todos os atendidos são avaliados; inelegível só se region filter */
  }
  return { eligible: reasons.length === 0, reasons, insufficient: def.window === "primeira" ? !p.firstVisit : false };
}

export type StudyPanel = {
  catalog: CatalogStudyDef;
  total: number;
  evaluated: number;
  eligible: number;
  ineligible: number;
  insufficient: number;
  ineligibleReasons: Record<string, number>;
  metrics: DenomMetric[];
  exams: { window: ResearchWindow; counts: StatusCount[] }[];
  tables: { title: string; rows: { label: string; n: number; denom: number; pct: number; text: string }[] }[];
  patients: Array<Record<string, unknown>>;
  caveats: string[];
  exportStudyId: string;
};

function dist(rows: PlatformPatient[], pick: (p: PlatformPatient) => string): { label: string; n: number; denom: number; pct: number; text: string }[] {
  const d = rows.length;
  const map: Record<string, number> = {};
  for (const r of rows) {
    const k = pick(r) || "desconhecido";
    map[k] = (map[k] || 0) + 1;
  }
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .map(([label, n]) => ({ label, n, denom: d, pct: pct(n, d), text: fracLabel(n, d, "elegíveis") }));
}

function anonymizeRows(rows: PlatformPatient[], def: CatalogStudyDef, named: boolean): Array<Record<string, unknown>> {
  return rows.map((p, i) => {
    const code = `P${String(i + 1).padStart(4, "0")}`;
    const exams = (def.window === "primeira" ? p.examsFirst : def.window === "acompanhamento" ? p.examsFollow : [...p.examsFirst, ...p.examsFollow]);
    const examFlat: Record<string, unknown> = {};
    for (const e of exams) {
      const prefix = `${e.window}_${e.key}`;
      examFlat[`${prefix}_status`] = e.status;
      examFlat[`${prefix}_valor`] = e.valueText || e.value || "";
      examFlat[`${prefix}_unidade`] = e.unit || "";
      examFlat[`${prefix}_data`] = e.measuredAt ? String(e.measuredAt).slice(0, 10) : "";
      examFlat[`${prefix}_hemolise`] = e.hemolysis ? "sim" : "nao";
      examFlat[`${prefix}_evidencia`] = e.evidence;
    }
    return {
      codigo: code,
      id: p.id,
      ...(named ? { nome: p.name } : {}),
      municipio: p.municipio,
      irece_regiao: p.inRegion ? "sim" : "nao",
      data_primeira_consulta: p.visitDate || "",
      certeza: p.certainty || "",
      idade: p.idade,
      sexo: p.sexo,
      has_chegada: p.hasChegada ? "sim" : "nao",
      dm_chegada: p.dmChegada ? "sim" : "nao",
      has_atual: p.hasAtual,
      dm_atual: p.dmAtual,
      drc_registrado: p.drcRegistrado,
      drc_laboratorial: p.drcLaboratorial ? "compativel" : "nao",
      estagio_g: p.estagioG,
      categoria_a: p.categoriaA,
      etiologia: p.etiologia,
      tfge_ultimo: p.tfgeLatest,
      creatinina_ultimo: p.creatLatest,
      k_chegada: p.kFirst,
      k_ultimo: p.kLatest,
      k_hemolise: p.kHemolysis ? "sim" : "nao",
      hco3_serico: p.hco3SerumLatest,
      hco3_gasometria: p.hco3GasoLatest,
      pth_ultimo: p.pthLatest,
      ieca: p.meds.unknown ? "desconhecido" : p.meds.ieca ? "sim" : "nao",
      bra: p.meds.unknown ? "desconhecido" : p.meds.bra ? "sim" : "nao",
      diuretico: p.meds.unknown ? "desconhecido" : p.meds.diuretico ? "sim" : "nao",
      investigacao_incompleta_chegada: p.insufficientFirst ? "sim" : "nao",
      investigacao_incompleta_acompanhamento: p.insufficientFollow ? "sim" : "nao",
      ...examFlat,
    };
  });
}

function metricsFor(def: CatalogStudyDef, eligible: PlatformPatient[], total: number): DenomMetric[] {
  const n = eligible.length;
  const m: DenomMetric[] = [metric("n", "Pacientes elegíveis", n, total, "pacientes avaliados")];
  const examsOf = (p: PlatformPatient, w: ResearchWindow) => (w === "primeira" ? p.examsFirst : p.examsFollow);
  const avail = (w: ResearchWindow, key: string) => eligible.filter((p) => available(examsOf(p, w), key)).length;

  if (def.id === "chegada") {
    m.push(metric("creat_1", "Chegam com creatinina", avail("primeira", "creatinina"), n, "elegíveis"));
    m.push(metric("tfge_1", "Chegam com TFGe registrada", avail("primeira", "tfge"), n, "elegíveis"));
    m.push(metric("eas_1", "Chegam com sumário de urina", avail("primeira", "eas"), n, "elegíveis"));
    m.push(metric("alb_1", "Chegam com albuminúria", avail("primeira", "albuminuria"), n, "elegíveis"));
    m.push(metric("prot_1", "Chegam com proteinúria", avail("primeira", "proteinuria"), n, "elegíveis"));
    m.push(metric("k_1", "Chegam com potássio", avail("primeira", "potassio"), n, "elegíveis"));
    m.push(metric("hco3_1", "Chegam com bicarbonato sérico/CO₂", avail("primeira", "bicarbonato_serico"), n, "elegíveis"));
    m.push(metric("gaso_1", "Chegam com gasometria", avail("primeira", "gasometria"), n, "elegíveis"));
    m.push(metric("ca_1", "Chegam com cálcio", avail("primeira", "calcio"), n, "elegíveis"));
    m.push(metric("p_1", "Chegam com fósforo", avail("primeira", "fosforo"), n, "elegíveis"));
    m.push(metric("pth_1", "Chegam com PTH", avail("primeira", "pth"), n, "elegíveis"));
    const soro = eligible.filter((p) => ["hbsag", "anti_hbs", "anti_hcv", "anti_hiv"].some((k) => available(p.examsFirst, k))).length;
    m.push(metric("soro_1", "Chegam com alguma sorologia", soro, n, "elegíveis"));
    m.push(metric("drc_1", "DRC mencionada na chegada", eligible.filter((p) => p.firstVisit?.drc === "sim").length, n, "elegíveis"));
    m.push(metric("dm_1", "Diabetes na chegada (evolução)", eligible.filter((p) => p.dmChegada).length, n, "elegíveis"));
    m.push(metric("has_1", "Hipertensão na chegada (evolução)", eligible.filter((p) => p.hasChegada).length, n, "elegíveis"));
    m.push(metric("inc_1", "Investigação renal básica insuficiente na chegada", eligible.filter((p) => p.insufficientFirst).length, n, "elegíveis"));
  }

  if (def.id === "drc") {
    const drcSim = eligible.filter((p) => p.drcRegistrado === "sim").length;
    m.push(metric("drc_reg", "DRC registrada no prontuário", drcSim, n, "elegíveis (amostra atendida)"));
    m.push(metric("drc_lab", "Critério laboratorial compatível com DRC", eligible.filter((p) => p.drcLaboratorial).length, n, "elegíveis"));
    const withG = eligible.filter((p) => /^G/.test(p.estagioG));
    m.push(metric("g_known", "Estágio G preenchido ou derivável", withG.length, n, "elegíveis"));
    const withA = eligible.filter((p) => /^A/.test(p.categoriaA));
    m.push(metric("a_known", "Categoria A preenchida ou derivável", withA.length, n, "elegíveis"));
    m.push(metric("inc_f", "Investigação incompleta no acompanhamento", eligible.filter((p) => p.insufficientFollow).length, n, "elegíveis"));
    m.push(metric("has_now", "HAS no perfil atual", eligible.filter((p) => p.hasAtual === "sim").length, n, "elegíveis"));
    m.push(metric("dm_now", "DM no perfil atual", eligible.filter((p) => p.dmAtual === "sim").length, n, "elegíveis"));
  }

  if (def.id === "potassio") {
    m.push(metric("k_1", "Chegam com potássio", avail("primeira", "potassio"), n, "elegíveis"));
    const kN = eligible.filter((p) => p.kLatest != null);
    m.push(metric("k_later", "Potássio em algum momento do acompanhamento", kN.length, n, "elegíveis"));
    const hyper = kN.filter((p) => (p.kLatest || 0) >= K_HYPER);
    const hypo = kN.filter((p) => (p.kLatest || 0) < K_HYPO);
    m.push(metric("hyper", "Hipercalemia (K ≥ 5,5)", hyper.length, kN.length, "com potássio medido"));
    m.push(metric("hyper_all", "Hipercalemia na coorte elegível", hyper.length, n, "elegíveis"));
    m.push(metric("hypo", "Hipocalemia (K < 3,5)", hypo.length, kN.length, "com potássio medido"));
    m.push(metric("k_alert", "K < 3,0 ou ≥ 6,0 (convenção de revisão)", kN.filter((p) => potassiumNeedsReview(p.kLatest)).length, kN.length, "com potássio medido"));
    m.push(metric("k_hemo", "Possível hemólise documentada no K", eligible.filter((p) => p.kHemolysis).length, kN.length, "com potássio medido"));
    const withMeds = eligible.filter((p) => !p.meds.unknown);
    m.push(metric("ieca", "IECA identificado no texto de medicamentos", eligible.filter((p) => p.meds.ieca).length, withMeds.length, "com medicamentos registrados"));
    m.push(metric("bra", "BRA identificado no texto de medicamentos", eligible.filter((p) => p.meds.bra).length, withMeds.length, "com medicamentos registrados"));
    m.push(metric("diu", "Diurético identificado no texto de medicamentos", eligible.filter((p) => p.meds.diuretico).length, withMeds.length, "com medicamentos registrados"));
  }

  if (def.id === "bicarbonato") {
    m.push(metric("hco3_1", "Chegam com bicarbonato sérico/CO₂", avail("primeira", "bicarbonato_serico"), n, "elegíveis"));
    m.push(metric("gaso_1", "Chegam com gasometria", avail("primeira", "gasometria"), n, "elegíveis"));
    const serum = eligible.filter((p) => p.hco3SerumLatest != null);
    const gaso = eligible.filter((p) => available(p.examsFollow, "gasometria") || p.hco3GasoLatest != null);
    m.push(metric("hco3_s", "Bicarbonato sérico / CO₂ total medido", serum.length, n, "elegíveis"));
    m.push(metric("gaso", "Gasometria disponível", gaso.length, n, "elegíveis"));
    const low = serum.filter((p) => (p.hco3SerumLatest || 0) < HCO3_LOW);
    m.push(metric("hco3_low", "HCO₃ sérico < 22 (convenção; não confirma acidose)", low.length, serum.length, "com HCO₃ sérico medido"));
    m.push(metric("hco3_low_all", "HCO₃ sérico < 22 na coorte", low.length, n, "elegíveis"));
    m.push(metric("ambos", "HCO₃ sérico e gasometria", eligible.filter((p) => p.hco3SerumLatest != null && (p.hco3GasoLatest != null || available(p.examsFollow, "gasometria"))).length, n, "elegíveis"));
  }

  if (def.id === "pth") {
    const pth = eligible.filter((p) => p.pthLatest != null);
    m.push(metric("pth_n", "PTH dosado", pth.length, n, "elegíveis"));
    m.push(metric("pth_hi", "PTH > 65 pg/mL (convenção, não diagnóstico de DMO)", pth.filter((p) => (p.pthLatest || 0) > PTH_HIGH).length, pth.length, "com PTH medido"));
    m.push(metric("ca", "Cálcio disponível", avail("acompanhamento", "calcio"), n, "elegíveis"));
    m.push(metric("p", "Fósforo disponível", avail("acompanhamento", "fosforo"), n, "elegíveis"));
    m.push(metric("fa", "Fosfatase alcalina disponível", avail("acompanhamento", "fosfatase_alcalina"), n, "elegíveis"));
    const panel = eligible.filter((p) => available(p.examsFollow, "pth") && available(p.examsFollow, "calcio") && available(p.examsFollow, "fosforo"));
    m.push(metric("mbd", "Painel Ca + P + PTH", panel.length, n, "elegíveis"));
  }

  if (def.id === "sorologias") {
    for (const k of ["hbsag", "anti_hbs", "anti_hcv", "anti_hiv"]) {
      const rows = eligible.filter((p) => available(p.examsFollow, k));
      m.push(metric(k, `${k} com resultado`, rows.length, n, "elegíveis"));
      const pos = rows.filter((p) => finding(p.examsFollow, k)?.valueText === "positivo").length;
      m.push(metric(`${k}_pos`, `${k} positivo`, pos, rows.length, `com ${k} registrado`));
    }
  }

  return m;
}

function tablesFor(def: CatalogStudyDef, eligible: PlatformPatient[]) {
  const tables: StudyPanel["tables"] = [];
  if (def.id === "drc" || def.id === "chegada") {
    tables.push({ title: "Estágio G (denominador = elegíveis)", rows: dist(eligible, (p) => p.estagioG) });
    tables.push({ title: "Categoria A (denominador = elegíveis)", rows: dist(eligible, (p) => p.categoriaA) });
  }
  if (def.id === "potassio") {
    const withK = eligible.filter((p) => p.kLatest != null);
    tables.push({
      title: "Potássio por estágio G (denominador = com K medido e G conhecido)",
      rows: dist(
        withK.filter((p) => /^G/.test(p.estagioG)),
        (p) => `${p.estagioG} · ${potassiumFlag(p.kLatest) || "—"}`
      ),
    });
  }
  if (def.id === "bicarbonato") {
    const withH = eligible.filter((p) => p.hco3SerumLatest != null && /^G/.test(p.estagioG));
    tables.push({
      title: "HCO₃ sérico < 22 por estágio G (denominador = com HCO₃ e G)",
      rows: dist(withH, (p) => `${p.estagioG} · ${((p.hco3SerumLatest || 0) < HCO3_LOW ? "reduzido" : "≥22")}`),
    });
  }
  if (def.id === "pth") {
    const withP = eligible.filter((p) => p.pthLatest != null && /^G/.test(p.estagioG));
    tables.push({
      title: "PTH > 65 por estágio G (denominador = com PTH e G)",
      rows: dist(withP, (p) => `${p.estagioG} · ${((p.pthLatest || 0) > PTH_HIGH ? "elevado" : "≤65")}`),
    });
  }
  if (def.id === "sorologias") {
    for (const k of ["hbsag", "anti_hbs", "anti_hcv", "anti_hiv"]) {
      tables.push({
        title: `${k} (denominador = elegíveis)`,
        rows: dist(eligible, (p) => finding(p.examsFollow, k)?.valueText || finding(p.examsFollow, k)?.status || "sem_informacao"),
      });
    }
  }
  return tables;
}

export function panelForCatalog(
  rows: PlatformPatient[],
  catalogId: string,
  opts: { anonymize?: boolean; regionOnly?: boolean } = {}
): StudyPanel | null {
  const def = CATALOG_BY_ID.get(catalogId);
  if (!def) return null;
  const evaluated = rows;
  const decisions = evaluated.map((p) => ({ p, el: eligibilityFor(def, p, { regionOnly: opts.regionOnly }) }));
  const eligible = decisions.filter((d) => d.el.eligible).map((d) => d.p);
  const ineligible = decisions.filter((d) => !d.el.eligible);
  const insufficient = decisions.filter((d) => d.el.insufficient);
  const reasonMap: Record<string, number> = {};
  for (const d of ineligible) {
    for (const r of d.el.reasons) reasonMap[r] = (reasonMap[r] || 0) + 1;
  }
  const windows: ResearchWindow[] = def.window === "ambas" ? ["primeira", "acompanhamento"] : def.window === "primeira" ? ["primeira"] : ["acompanhamento"];
  const exams = windows.map((w) => ({ window: w, counts: def.exams.map((k) => countStatus(eligible, w, k)) }));
  const named = opts.anonymize === false;
  return {
    catalog: def,
    total: rows.length,
    evaluated: evaluated.length,
    eligible: eligible.length,
    ineligible: ineligible.length,
    insufficient: insufficient.length,
    ineligibleReasons: reasonMap,
    metrics: metricsFor(def, eligible, rows.length),
    exams,
    tables: tablesFor(def, eligible),
    patients: anonymizeRows(eligible, def, named),
    caveats: def.caveats,
    exportStudyId: catalogStudyId(def.id),
  };
}

export function applyParsedQuestion(rows: PlatformPatient[], parsed: ParsedQuestion): {
  parsed: ParsedQuestion;
  n: number;
  total: number;
  withData: number;
  patients: PlatformPatient[];
} {
  const window: ResearchWindow = parsed.window === "primeira" ? "primeira" : "acompanhamento";
  let base = rows;
  if (parsed.window === "primeira") base = base.filter((p) => p.firstVisit);
  if (parsed.regionIrece) base = base.filter((p) => p.inRegion);
  if (parsed.drc === "sim") base = base.filter((p) => p.drcRegistrado === "sim" || p.drcLaboratorial);
  if (parsed.stagesG.length) {
    const set = new Set(parsed.stagesG);
    base = base.filter((p) => set.has(p.estagioG) || (set.has("G3") && /^G3/.test(p.estagioG)));
  }
  const examsOf = (p: PlatformPatient) => (window === "primeira" ? p.examsFirst : p.examsFollow);
  const kOf = (p: PlatformPatient) => (window === "primeira" ? p.kFirst : p.kLatest);

  let withDataRows = base;
  if (parsed.findings.includes("hipercalemia") || parsed.findings.includes("hipocalemia")) {
    withDataRows = base.filter((p) => kOf(p) != null);
  } else if (parsed.findings.includes("hco3_baixo")) {
    withDataRows = base.filter((p) => p.hco3SerumLatest != null);
  } else if (parsed.findings.includes("pth_alto")) {
    withDataRows = base.filter((p) => p.pthLatest != null);
  } else if (parsed.examsPresent.length) {
    withDataRows = base.filter((p) => parsed.examsPresent.every((k) => available(examsOf(p), k)));
  }

  let list = base;
  if (parsed.examsPresent.length && !parsed.findings.length) {
    list = list.filter((p) => parsed.examsPresent.every((k) => available(examsOf(p), k)));
  }
  if (parsed.examsMissing.length) {
    list = list.filter((p) => parsed.examsMissing.some((k) => !available(examsOf(p), k)));
  }
  if (parsed.findings.includes("hipercalemia")) list = list.filter((p) => kOf(p) != null && kOf(p)! >= K_HYPER);
  if (parsed.findings.includes("hipocalemia")) list = list.filter((p) => kOf(p) != null && kOf(p)! < K_HYPO);
  if (parsed.findings.includes("hco3_baixo")) list = list.filter((p) => p.hco3SerumLatest != null && p.hco3SerumLatest < HCO3_LOW);
  if (parsed.findings.includes("pth_alto")) list = list.filter((p) => p.pthLatest != null && p.pthLatest > PTH_HIGH);

  return { parsed, n: list.length, total: rows.length, withData: withDataRows.length, patients: list };
}

export async function platformOverview(doctorId: string) {
  const rows = await buildPlatformSnapshot(doctorId);
  const audit = auditFromSnapshot(rows);
  const studies = CATALOG_STUDIES.map((s) => {
    const panel = panelForCatalog(rows, s.id, { anonymize: true, regionOnly: false });
    return {
      id: s.id,
      letter: s.letter,
      title: s.title,
      question: s.question,
      window: s.window,
      eligible: panel?.eligible || 0,
      total: panel?.total || 0,
    };
  });
  return { audit, studies, total: rows.length };
}

export async function platformStudy(doctorId: string, catalogId: string, opts: { anonymize?: boolean; regionOnly?: boolean } = {}) {
  const rows = await buildPlatformSnapshot(doctorId);
  const panel = panelForCatalog(rows, catalogId, opts);
  if (!panel) return null;
  const gate = await exportGate(panel.exportStudyId, doctorId, panel.catalog.type);
  const patients = opts.anonymize === false
    ? panel.patients
    : panel.patients;
  return { ...panel, patients, export: gate };
}

export { parseResearchQuestion, CATALOG_STUDIES };
