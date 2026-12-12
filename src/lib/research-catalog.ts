/**
 * Catálogo de estudos nefrológicos (client-safe) + pergunta em linguagem natural.
 * Cada estudo tem população, janela temporal, critérios e variáveis próprias.
 * Frequências da amostra ambulatorial NÃO são prevalências municipais.
 */

import type { Operator } from "./research-fields";
import {
  foldPt,
  PLATFORM_EXAMS_BY_KEY,
  type ResearchWindow,
} from "./research-exam-status";

export type QuestionFilter = { field: string; op: Operator; value: string; value2?: string };

export type CatalogLetter = "A" | "B" | "C" | "D" | "E" | "F";

export type CatalogStudyDef = {
  id: string;
  letter: CatalogLetter;
  title: string;
  question: string;
  window: ResearchWindow | "ambas";
  type: "coorte_retro" | "transversal";
  inclusion: string[];
  exclusion: string[];
  exams: string[];
  objectives: string[];
  caveats: string[];
};

export const SAMPLE_CAVEAT =
  "Estas frequências descrevem os pacientes atendidos neste ambulatório. Não representam prevalência do município de Irecê nem da região.";

export const NO_INVENT_CAVEAT =
  "O sistema não inventa resultados, não apaga registros e não confirma diagnóstico sem dado no prontuário ou validação médica.";

export const EXAM_STATUS_CAVEAT =
  "Exame ausente no prontuário é “sem informação suficiente”, nunca “não solicitado”, salvo menção explícita.";

/** Recorte operacional de municípios da região de Irecê — filtro, não censo. */
export const IRECE_REGION = [
  "irece",
  "lapao",
  "xique-xique",
  "xique xique",
  "presidente dutra",
  "barro alto",
  "canarana",
  "central",
  "gentio do ouro",
  "itaguacu da bahia",
  "joao dourado",
  "jussara",
];

export function inIreceRegion(municipio: string): boolean {
  const f = foldPt(municipio);
  if (!f) return false;
  return IRECE_REGION.some((m) => f.includes(m));
}

export const CATALOG_STUDIES: CatalogStudyDef[] = [
  {
    id: "chegada",
    letter: "A",
    title: "Como o paciente chega ao nefrologista no interior",
    question: "Qual o perfil clínico, os exames disponíveis e a qualidade da investigação na primeira consulta especializada?",
    window: "primeira",
    type: "coorte_retro",
    inclusion: [
      "Pacientes cadastrados com ao menos uma âncora de primeira consulta (agendamento, evolução ou cadastro).",
      "Apenas informações com data até o atendimento índice (exames trazidos), sem usar retrospectivamente exames de retornos.",
    ],
    exclusion: [
      "Pacientes arquivados.",
      "Exames medidos depois da primeira consulta (entram só como “solicitado após”, nunca como dado da chegada).",
    ],
    exams: ["creatinina", "tfge", "eas", "albuminuria", "proteinuria", "potassio", "bicarbonato_serico", "gasometria", "calcio", "fosforo", "pth", "hbsag", "anti_hbs", "anti_hcv", "anti_hiv", "usg_renal"],
    objectives: [
      "Quantos chegam com creatinina, TFGe registrada, sumário de urina, albuminúria/proteinúria, potássio, bicarbonato/gasometria, cálcio/fósforo/PTH e sorologias.",
      "Quantos chegam com suspeita ou diagnóstico de DRC, diabetes ou hipertensão mencionados na chegada.",
      "Quantos chegam sem investigação renal básica suficiente (falta creatinina ou falta todo o eixo urinário).",
    ],
    caveats: [SAMPLE_CAVEAT, NO_INVENT_CAVEAT, EXAM_STATUS_CAVEAT, "TFGe calculada pelo estudo a partir da creatinina não conta como “chegou com TFGe”."],
  },
  {
    id: "drc",
    letter: "B",
    title: "DRC nos pacientes atendidos em Irecê e região",
    question: "Qual a frequência de DRC confirmada, as categorias G e A, etiologias, fatores de risco e investigação incompleta na coorte atendida?",
    window: "acompanhamento",
    type: "transversal",
    inclusion: [
      "Todos os pacientes ativos do médico (população atendida, não a população geral).",
      "DRC “registrada” só se o prontuário marcar DRC = sim.",
      "DRC “laboratorialmente compatível” se houver critério KDIGO nos exames (G3+ ou dano A2/A3 ou TFGe <60 em duas datas ≥90 dias) — não substitui diagnóstico clínico.",
    ],
    exclusion: ["Pacientes arquivados.", "Não se extrapola para prevalência municipal."],
    exams: ["creatinina", "tfge", "albuminuria", "proteinuria", "eas"],
    objectives: [
      "Frequência de DRC registrada vs critério laboratorial vs dados insuficientes.",
      "Distribuição G1–G5 e A1–A3 entre quem tem TFGe/albuminúria medidas.",
      "Etiologias e fatores de risco (HAS, DM) quando preenchidos.",
      "Investigação incompleta no acompanhamento.",
    ],
    caveats: [SAMPLE_CAVEAT, NO_INVENT_CAVEAT, "O filtro “Irecê e região” é recorte operacional de municípios, não um inquérito populacional."],
  },
  {
    id: "potassio",
    letter: "C",
    title: "Avaliação do potássio no interior",
    question: "Quantos chegam com potássio, quantos dosam depois, quantos têm hiper/hipocalemia, e como isso se distribui por estágio de DRC e uso de IECA/BRA/diuréticos?",
    window: "ambas",
    type: "coorte_retro",
    inclusion: ["Pacientes da coorte com âncora de atendimento.", "Hipercalemia convencional: K ≥ 5,5 mEq/L. Hipocalemia: K < 3,5 mEq/L."],
    exclusion: ["Não classifica hipercalemia em quem não tem K medido.", "Não afirma causalidade com medicamentos."],
    exams: ["potassio"],
    objectives: [
      "K na primeira consulta vs K em qualquer momento do acompanhamento.",
      "Distribuição dos resultados por estágio G (denominador = quem tem K e G).",
      "Relação descritiva com IECA, BRA e diuréticos quando o texto de medicamentos permite identificar a classe.",
      "Valores fora da faixa que, por convenção, merecem revisão (K < 3,0 ou ≥ 6,0), com sinalização de hemólise se documentada.",
    ],
    caveats: [SAMPLE_CAVEAT, NO_INVENT_CAVEAT, EXAM_STATUS_CAVEAT, "Hemólise pré-analítica só é marcada quando origem/meta/texto a documentam."],
  },
  {
    id: "bicarbonato",
    letter: "D",
    title: "Bicarbonato e distúrbios ácido-base",
    question: "Quantos têm bicarbonato sérico/CO₂ total ou gasometria, quantos têm HCO₃ reduzido, e como isso se distribui nos estágios de DRC?",
    window: "ambas",
    type: "coorte_retro",
    inclusion: [
      "Bicarbonato sérico/CO₂ total é variável distinta do HCO₃ calculado na gasometria.",
      "HCO₃ reduzido: valor < 22 mEq/L (convenção analítica, não diagnóstico de acidose).",
    ],
    exclusion: ["Não confirma acidose metabólica por um resultado isolado.", "Não mistura HCO₃ da gasometria com CO₂ total sem identificação."],
    exams: ["bicarbonato_serico", "gasometria"],
    objectives: [
      "Disponibilidade na chegada vs no acompanhamento.",
      "HCO₃ sérico reduzido entre os medidos, por estágio G.",
      "Quem tem gasometria além do HCO₃ sérico (investigação adicional de possível acidose).",
    ],
    caveats: [SAMPLE_CAVEAT, NO_INVENT_CAVEAT, "Acidose metabólica exige contexto clínico (pH, pCO₂, ânion gap, quadro). Um HCO₃ baixo isolado não confirma o diagnóstico."],
  },
  {
    id: "pth",
    letter: "E",
    title: "PTH e metabolismo mineral-ósseo",
    question: "Quantos têm PTH, cálcio, fósforo e fosfatase alcalina, quantos têm PTH elevado, e como isso se distribui conforme a função renal?",
    window: "acompanhamento",
    type: "transversal",
    inclusion: ["PTH elevado: > 65 pg/mL (limite convencional de PTH intacto) — não é diagnóstico de distúrbio mineral-ósseo da DRC."],
    exclusion: ["Não afirma DMO/SHPT sem validação médica."],
    exams: ["pth", "calcio", "fosforo", "fosfatase_alcalina"],
    objectives: [
      "PTH dosado vs sem informação vs solicitado.",
      "Cálcio, fósforo e FA no mesmo paciente (painel mineral-ósseo).",
      "Distribuição por estágio G entre quem tem PTH medido.",
    ],
    caveats: [SAMPLE_CAVEAT, NO_INVENT_CAVEAT, EXAM_STATUS_CAVEAT],
  },
  {
    id: "sorologias",
    letter: "F",
    title: "Sorologias no interior",
    question: "Quantos possuem HBsAg, anti-HBs, anti-HCV e HIV registrados, com que resultados, e quantos não têm informação?",
    window: "ambas",
    type: "transversal",
    inclusion: ["Resultado qualitativo só entra se a evolução/perfil registrar positivo, negativo ou indeterminado."],
    exclusion: ["Número isolado em laboratório sem interpretação qualitativa não vira positivo/negativo."],
    exams: ["hbsag", "anti_hbs", "anti_hcv", "anti_hiv"],
    objectives: [
      "Cobertura de cada marcador na chegada e no acompanhamento.",
      "Positivo / negativo / indeterminado / sem registro.",
    ],
    caveats: [SAMPLE_CAVEAT, NO_INVENT_CAVEAT, EXAM_STATUS_CAVEAT],
  },
];

export const CATALOG_BY_ID = new Map(CATALOG_STUDIES.map((s) => [s.id, s]));

export function catalogStudyId(id: string): string {
  return `catalog:${id}`;
}

export type ParsedQuestion = {
  question: string;
  catalogId: string | null;
  window: ResearchWindow | "ambas";
  stagesG: string[];
  municipio: string | null;
  regionIrece: boolean;
  examsMissing: string[];
  examsPresent: string[];
  findings: string[];
  drc: "sim" | "nao" | "desconhecido" | null;
  filters: QuestionFilter[];
  summary: string[];
  caveats: string[];
};

const EXAM_HINTS: { keys: string[]; re: RegExp }[] = [
  { keys: ["potassio"], re: /\bpotassio\b|\bk\+\b|\bcalemia\b/ },
  { keys: ["pth"], re: /\bpth\b|paratormon/ },
  { keys: ["albuminuria"], re: /\balbuminur/ },
  { keys: ["proteinuria"], re: /\bproteinur/ },
  { keys: ["creatinina"], re: /\bcreatinina\b/ },
  { keys: ["tfge"], re: /\btfge\b|\btfg\b|\begfr\b/ },
  { keys: ["eas"], re: /\beas\b|sumario de urina|urina tipo 1/ },
  { keys: ["bicarbonato_serico"], re: /\bbicarbonato\b|\bhco3\b|\bco2 total\b/ },
  { keys: ["gasometria"], re: /\bgasometria\b/ },
  { keys: ["calcio"], re: /\bcalcio\b/ },
  { keys: ["fosforo"], re: /\bfosforo\b|\bfosfato\b/ },
  { keys: ["hbsag"], re: /\bhbsag\b/ },
  { keys: ["anti_hbs"], re: /\banti-?hbs\b/ },
  { keys: ["anti_hcv"], re: /\banti-?hcv\b|\bhcv\b/ },
  { keys: ["anti_hiv"], re: /\bhiv\b/ },
  { keys: ["usg_renal"], re: /\busg\b|ultrasson/ },
];

function stagesFromText(f: string): string[] {
  const out = new Set<string>();
  if (/g3\s*a\s*g5|g3-g5|g3 ate g5|g3 a g5/.test(f)) {
    ["G3", "G3a", "G3b", "G4", "G5"].forEach((g) => out.add(g));
  }
  if (/g4\s*a\s*g5|g4-g5/.test(f)) {
    ["G4", "G5"].forEach((g) => out.add(g));
  }
  const single = f.match(/\bg([1-5][ab]?)\b/g) || [];
  for (const m of single) {
    const g = `G${m.slice(1).toUpperCase()}`;
    if (g === "G3") {
      out.add("G3");
      out.add("G3a");
      out.add("G3b");
    } else out.add(g);
  }
  return [...out];
}

export function parseResearchQuestion(raw: string): ParsedQuestion {
  const question = String(raw || "").trim();
  const f = foldPt(question);
  const parsed: ParsedQuestion = {
    question,
    catalogId: null,
    window: "acompanhamento",
    stagesG: [],
    municipio: null,
    regionIrece: false,
    examsMissing: [],
    examsPresent: [],
    findings: [],
    drc: null,
    filters: [],
    summary: [],
    caveats: [SAMPLE_CAVEAT, NO_INVENT_CAVEAT, EXAM_STATUS_CAVEAT],
  };

  if (/primeira consulta|na chegada|chegaram|chegam|ao nefrologista/.test(f)) {
    parsed.window = "primeira";
    parsed.catalogId = "chegada";
  }
  if (/acompanhamento|posterior|depois|ao longo|retornos/.test(f) && parsed.window === "primeira") {
    parsed.window = "ambas";
  } else if (/acompanhamento|ao longo|retornos/.test(f)) {
    parsed.window = "acompanhamento";
  }

  if (/potassio|calemia/.test(f) && !parsed.catalogId) parsed.catalogId = "potassio";
  if (/bicarbonato|acido-base|acidose|gasometria/.test(f) && parsed.catalogId !== "chegada") parsed.catalogId = "bicarbonato";
  if (/\bpth\b|mineral-osseo|fosfatase/.test(f) && !["chegada", "potassio"].includes(parsed.catalogId || "")) parsed.catalogId = "pth";
  if (/sorolog|hbsag|anti-hcv|\bhiv\b/.test(f) && !parsed.catalogId) parsed.catalogId = "sorologias";
  if (/\bdrc\b/.test(f) && !parsed.catalogId) parsed.catalogId = "drc";

  parsed.stagesG = stagesFromText(f);
  if (/irece|regiao/.test(f)) {
    parsed.regionIrece = true;
    parsed.municipio = "irece";
  }

  if (/\bdrc\b/.test(f)) parsed.drc = "sim";

  const missingContext = /\bsem\b|faltantes|nao (tem|possuem|trouxeram|chegaram com)|ausen/.test(f);
  const presentContext = /\bcom\b|possuem|dosad|medid|registr/.test(f) && !missingContext;

  for (const h of EXAM_HINTS) {
    if (!h.re.test(f)) continue;
    if (missingContext) parsed.examsMissing.push(...h.keys);
    else if (presentContext) parsed.examsPresent.push(...h.keys);
    else parsed.examsPresent.push(...h.keys);
  }
  if (/hipercalemia|k alto|potassio (elevado|alto)/.test(f)) parsed.findings.push("hipercalemia");
  if (/hipocalemia|k baixo|potassio (baixo|reduzido)/.test(f)) parsed.findings.push("hipocalemia");
  if (/bicarbonato (reduzido|baixo)|hco3 (reduzido|baixo)/.test(f)) parsed.findings.push("hco3_baixo");
  if (/pth (elevado|alto)/.test(f)) parsed.findings.push("pth_alto");

  parsed.examsMissing = [...new Set(parsed.examsMissing)];
  parsed.examsPresent = [...new Set(parsed.examsPresent.filter((k) => !parsed.examsMissing.includes(k)))];
  const findingExam: Record<string, string> = {
    hipercalemia: "potassio",
    hipocalemia: "potassio",
    hco3_baixo: "bicarbonato_serico",
    pth_alto: "pth",
  };
  const findingKeys = new Set(parsed.findings.map((f) => findingExam[f]).filter(Boolean));
  parsed.examsPresent = parsed.examsPresent.filter((k) => !findingKeys.has(k));

  if (parsed.drc === "sim") parsed.filters.push({ field: "drc", op: "=", value: "sim" });
  if (parsed.stagesG.length === 1) parsed.filters.push({ field: "estagio_g", op: "=", value: parsed.stagesG[0] });

  parsed.summary.push(`Janela: ${parsed.window === "primeira" ? "primeira consulta" : parsed.window === "ambas" ? "chegada e acompanhamento, identificadas em separado" : "acompanhamento (todos os exames)"}.`);
  if (parsed.catalogId) {
    const cat = CATALOG_BY_ID.get(parsed.catalogId);
    if (cat) parsed.summary.push(`Estudo de catálogo próximo: ${cat.letter} — ${cat.title}.`);
  }
  if (parsed.stagesG.length) parsed.summary.push(`Estágios G: ${parsed.stagesG.join(", ")}.`);
  if (parsed.examsMissing.length) {
    parsed.summary.push(
      `Sem exame (união): ${parsed.examsMissing.map((k) => PLATFORM_EXAMS_BY_KEY.get(k)?.label || k).join("; ")}.`
    );
  }
  if (parsed.examsPresent.length) {
    parsed.summary.push(
      `Com exame disponível: ${parsed.examsPresent.map((k) => PLATFORM_EXAMS_BY_KEY.get(k)?.label || k).join("; ")}.`
    );
  }
  if (parsed.findings.length) parsed.summary.push(`Achados (convenção analítica): ${parsed.findings.join(", ")}.`);
  if (parsed.regionIrece) parsed.summary.push("Recorte geográfico operacional: Irecê e região (não é prevalência municipal).");
  if (!question) parsed.summary.push("Pergunta vazia.");

  return parsed;
}

export function questionToStudyDraft(parsed: ParsedQuestion): {
  title: string;
  question: string;
  type: "coorte_retro" | "transversal" | "projeto_livre";
  filters: QuestionFilter[];
  variables: string[];
  sources: string[];
} {
  const cat = parsed.catalogId ? CATALOG_BY_ID.get(parsed.catalogId) : null;
  const variables = [
    ...new Set([
      "idade",
      "sexo",
      "cidade",
      "drc",
      "estagio_g",
      "categoria_a",
      "has",
      "dm",
      ...parsed.examsPresent.concat(parsed.examsMissing).map((k) => {
        const labs = PLATFORM_EXAMS_BY_KEY.get(k)?.labKeys || [];
        return labs[0] ? `lab_${labs[0]}` : k;
      }),
    ]),
  ];
  return {
    title: cat ? `${cat.letter}. ${cat.title}` : parsed.question.slice(0, 80) || "Investigação",
    question: parsed.question,
    type: cat?.type || "projeto_livre",
    filters: parsed.filters,
    variables,
    sources: [
      parsed.catalogId ? `catalog:${parsed.catalogId}` : "catalog:livre",
      `window:${parsed.window}`,
    ],
  };
}
