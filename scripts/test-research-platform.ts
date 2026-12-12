import assert from "node:assert/strict";
import {
  classifyResearchExam,
  classifyMedications,
  potassiumFlag,
  potassiumNeedsReview,
  hco3Low,
  parseQualitativeSerology,
  PLATFORM_EXAMS_BY_KEY,
  type ClassifyInput,
} from "../src/lib/research-exam-status";
import {
  parseResearchQuestion,
  inIreceRegion,
  CATALOG_BY_ID,
  questionToStudyDraft,
} from "../src/lib/research-catalog";
import { panelForCatalog, auditFromSnapshot, applyParsedQuestion, type PlatformPatient } from "../src/lib/research-platform";
import { splitLabsAtVisit } from "../src/lib/first-visit";

function exam(partial: Partial<ClassifyInput> & { key: string }): ReturnType<typeof classifyResearchExam> {
  const def = PLATFORM_EXAMS_BY_KEY.get(partial.key)!;
  return classifyResearchExam({
    def,
    window: partial.window || "primeira",
    labsInWindow: partial.labsInWindow || [],
    labsAfterWindow: partial.labsAfterWindow || [],
    textInWindow: partial.textInWindow || "",
    textAfter: partial.textAfter || "",
    docsInWindow: partial.docsInWindow || "",
    docsAfter: partial.docsAfter || "",
    profileValue: partial.profileValue,
    easFromNote: partial.easFromNote,
    usgFromArtifacts: partial.usgFromArtifacts,
  });
}

{
  const r = exam({ key: "potassio" });
  assert.equal(r.status, "sem_informacao");
  assert.match(r.evidence, /não há resultado|Não há resultado/i);
}

{
  const r = exam({
    key: "potassio",
    labsInWindow: [{ testKey: "potassio", value: 5.8, unit: "mEq/L", measuredAt: "2024-03-01T00:00:00.000Z" }],
  });
  assert.equal(r.status, "disponivel");
  assert.equal(r.value, 5.8);
}

{
  const r = exam({
    key: "potassio",
    labsAfterWindow: [{ testKey: "potassio", value: 4.2, unit: "mEq/L", measuredAt: "2024-06-01T00:00:00.000Z" }],
  });
  assert.equal(r.status, "solicitado");
  assert.match(r.evidence, /posterior|após/i);
}

{
  const r = exam({
    key: "potassio",
    textInWindow: "Solicitei potássio e creatinina.",
  });
  assert.equal(r.status, "solicitado");
}

{
  const r = exam({
    key: "pth",
    textInWindow: "Não solicitei PTH neste paciente.",
  });
  assert.equal(r.status, "nao_solicitado");
}

{
  const r = exam({
    key: "pth",
    textInWindow: "PTH não aplicável neste protocolo.",
  });
  assert.equal(r.status, "nao_aplicavel");
}

{
  const r = exam({
    key: "creatinina",
    textInWindow: "Paciente chegou sem exames.",
  });
  assert.equal(r.status, "sem_informacao", "chegou sem exames não prova que o exame não foi solicitado");
}

{
  const r = exam({
    key: "potassio",
    window: "acompanhamento",
    labsInWindow: [{ testKey: "potassio", value: 4.1, measuredAt: "2024-09-01T00:00:00.000Z", origin: "hemolise" }],
  });
  assert.equal(r.hemolysis, true);
}

{
  const { brought, after } = splitLabsAtVisit(
    [
      { testKey: "creatinina", value: 1.1, measuredAt: "2024-03-01T00:00:00.000Z" },
      { testKey: "creatinina", value: 3.9, measuredAt: "2024-09-01T00:00:00.000Z" },
    ],
    "2024-03-10T14:00:00.000Z"
  );
  const first = exam({ key: "creatinina", labsInWindow: brought, labsAfterWindow: after });
  const follow = exam({ key: "creatinina", window: "acompanhamento", labsInWindow: [...brought, ...after] });
  assert.equal(first.status, "disponivel");
  assert.equal(first.value, 1.1);
  assert.equal(follow.status, "disponivel");
  assert.equal(follow.value, 3.9);
}

assert.equal(potassiumFlag(5.5), "hipercalemia");
assert.equal(potassiumFlag(3.4), "hipocalemia");
assert.equal(potassiumFlag(4.2), "normal");
assert.equal(potassiumNeedsReview(6.1), true);
assert.equal(hco3Low(21), true);
assert.equal(hco3Low(22), false);

{
  const meds = classifyMedications("Losartana 50 mg + furosemida 40 mg");
  assert.equal(meds.bra, true);
  assert.equal(meds.diuretico, true);
  assert.equal(meds.ieca, false);
  assert.equal(classifyMedications("").unknown, true);
}

assert.equal(parseQualitativeSerology("HBsAg: não reagente. Anti-HCV positivo.", ["hbsag", "hbs ag"]), "negativo");
assert.equal(parseQualitativeSerology("Anti-HCV positivo.", ["anti-hcv", "anti hcv", "hcv"]), "positivo");

assert.equal(inIreceRegion("Irecê - BA"), true);
assert.equal(inIreceRegion("Salvador"), false);

{
  const q = parseResearchQuestion("Qual a frequência de bicarbonato reduzido nos pacientes com DRC G3 a G5?");
  assert.equal(q.catalogId, "bicarbonato");
  assert.ok(q.stagesG.includes("G3a") && q.stagesG.includes("G5"));
  assert.ok(q.findings.includes("hco3_baixo"));
  assert.ok(!q.examsPresent.includes("bicarbonato_serico"));
  assert.ok(q.caveats.some((c) => /prevalência/i.test(c) || /prevalencia/i.test(c) || /municip/i.test(c)));
}

{
  const r = exam({
    key: "tfge",
    window: "primeira",
    labsInWindow: [{
      testKey: "tfge",
      value: 28,
      measuredAt: "2024-03-08T00:00:00.000Z",
      origin: "CKD-EPI 2021",
      meta: { basedOnTestKey: "creatinina" },
    }],
  });
  assert.equal(r.status, "sem_informacao", "TFGe automática da creatinina não conta como trazida na chegada");
}

{
  const q = parseResearchQuestion("Quantos pacientes chegaram à primeira consulta sem potássio, PTH ou avaliação de albuminúria?");
  assert.equal(q.window, "primeira");
  assert.ok(q.examsMissing.includes("potassio"));
  assert.ok(q.examsMissing.includes("pth"));
  assert.ok(q.examsMissing.includes("albuminuria"));
  const draft = questionToStudyDraft(q);
  assert.ok(draft.sources?.some((s) => s.startsWith("window:")));
}

function emptyExams(window: "primeira" | "acompanhamento") {
  return [...PLATFORM_EXAMS_BY_KEY.values()].map((def) =>
    exam({ key: def.key, window })
  );
}

function patient(over: Partial<PlatformPatient> = {}): PlatformPatient {
  return {
    id: over.id || "p1",
    name: "A",
    visitAt: "2024-03-10T14:00:00.000Z",
    visitDate: "2024-03-10",
    certainty: "provavel",
    municipio: over.municipio || "Irecê",
    inRegion: over.inRegion ?? true,
    idade: 60,
    sexo: "feminino",
    firstVisit: over.firstVisit ?? ({ drc: "desconhecido" } as PlatformPatient["firstVisit"]),
    examsFirst: over.examsFirst || emptyExams("primeira"),
    examsFollow: over.examsFollow || emptyExams("acompanhamento"),
    hasChegada: false,
    dmChegada: false,
    hasAtual: "desconhecido",
    dmAtual: "desconhecido",
    drcRegistrado: over.drcRegistrado || "desconhecido",
    drcLaboratorial: over.drcLaboratorial || false,
    estagioG: over.estagioG || "desconhecido",
    categoriaA: over.categoriaA || "desconhecido",
    etiologia: "desconhecido",
    tfgeLatest: over.tfgeLatest ?? null,
    creatLatest: null,
    kFirst: over.kFirst ?? null,
    kLatest: over.kLatest ?? null,
    kHemolysis: false,
    hco3SerumLatest: over.hco3SerumLatest ?? null,
    hco3GasoLatest: null,
    pthLatest: over.pthLatest ?? null,
    meds: { ieca: false, bra: false, diuretico: false, unknown: true, raw: "" },
    insufficientFirst: true,
    insufficientFollow: true,
    ...over,
  };
}

{
  const kFirst = exam({
    key: "potassio",
    labsInWindow: [{ testKey: "potassio", value: 4.0, measuredAt: "2024-03-01T00:00:00.000Z" }],
  });
  const kFollow = exam({
    key: "potassio",
    window: "acompanhamento",
    labsInWindow: [{ testKey: "potassio", value: 6.2, measuredAt: "2024-09-01T00:00:00.000Z" }],
  });
  const rows = [
    patient({
      id: "a",
      kFirst: 4,
      kLatest: 6.2,
      examsFirst: emptyExams("primeira").map((e) => (e.key === "potassio" ? kFirst : e)),
      examsFollow: emptyExams("acompanhamento").map((e) => (e.key === "potassio" ? kFollow : e)),
    }),
    patient({ id: "b", kFirst: null, kLatest: null }),
  ];
  const panel = panelForCatalog(rows, "potassio")!;
  assert.equal(panel.eligible, 2);
  const hyper = panel.metrics.find((m) => m.key === "hyper");
  assert.ok(hyper);
  assert.equal(hyper!.n, 1);
  assert.equal(hyper!.denom, 1, "hipercalemia usa quem tem K medido, não a coorte toda");
  const hyperAll = panel.metrics.find((m) => m.key === "hyper_all");
  assert.equal(hyperAll!.denom, 2);
}

{
  const rows = [
    patient({ id: "a", drcRegistrado: "sim", estagioG: "G4", hco3SerumLatest: 18 }),
    patient({ id: "b", drcRegistrado: "sim", estagioG: "G4", hco3SerumLatest: null }),
  ];
  const parsed = parseResearchQuestion("Qual a frequência de bicarbonato reduzido nos pacientes com DRC G3 a G5?");
  const applied = applyParsedQuestion(rows, parsed);
  assert.equal(applied.n, 1);
  assert.equal(applied.withData, 1);
}

{
  const audit = auditFromSnapshot([patient({ id: "x" })]);
  assert.equal(audit.total, 1);
  const creat = audit.windows.primeira.exams.find((e) => e.key === "creatinina");
  assert.equal(creat?.sem_informacao, 1);
  assert.equal(creat?.nao_solicitado, 0);
}

assert.ok(CATALOG_BY_ID.get("chegada")?.window === "primeira");
assert.ok(CATALOG_BY_ID.get("drc")?.window === "acompanhamento");

console.log("test-research-platform: ok");
