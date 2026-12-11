/**
 * Status de exame para pesquisa científica (client-safe).
 *
 * Cinco estados — ausência no prontuário NUNCA vira “não solicitado”.
 * 1. disponivel — resultado registrado na janela
 * 2. solicitado — há prova de pedido, sem resultado na janela
 * 3. nao_solicitado — texto/documento afirma que não foi pedido
 * 4. sem_informacao — não dá para saber se foi solicitado
 * 5. nao_aplicavel — protocolo/paciente torna o exame não aplicável
 */

export const RESEARCH_EXAM_STATUSES = [
  "disponivel",
  "solicitado",
  "nao_solicitado",
  "sem_informacao",
  "nao_aplicavel",
] as const;

export type ResearchExamStatus = (typeof RESEARCH_EXAM_STATUSES)[number];

export const RESEARCH_EXAM_STATUS_LABEL: Record<ResearchExamStatus, string> = {
  disponivel: "Realizado, resultado disponível",
  solicitado: "Solicitado, resultado ainda não disponível",
  nao_solicitado: "Comprovadamente não solicitado",
  sem_informacao: "Sem informação suficiente para saber se foi solicitado",
  nao_aplicavel: "Não aplicável ao paciente ou ao protocolo",
};

export const RESEARCH_EXAM_STATUS_SHORT: Record<ResearchExamStatus, string> = {
  disponivel: "Disponível",
  solicitado: "Solicitado",
  nao_solicitado: "Não solicitado",
  sem_informacao: "Sem informação",
  nao_aplicavel: "Não aplicável",
};

export type ResearchWindow = "primeira" | "acompanhamento";

export const RESEARCH_WINDOW_LABEL: Record<ResearchWindow, string> = {
  primeira: "Primeira consulta (congelada na chegada)",
  acompanhamento: "Acompanhamento (todas as consultas e exames posteriores)",
};

export function foldPt(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export type PlatformExamDef = {
  key: string;
  label: string;
  group: string;
  /** Chaves numéricas em lab_results. */
  labKeys: string[];
  /** Termos no texto de evolução/pedido. */
  aliases: string[];
  qualitative?: boolean;
};

export const PLATFORM_EXAMS: PlatformExamDef[] = [
  { key: "creatinina", label: "Creatinina", group: "Função renal", labKeys: ["creatinina"], aliases: ["creatinina", "creat"] },
  { key: "tfge", label: "TFGe registrada", group: "Função renal", labKeys: ["tfge", "tfge_cistatina"], aliases: ["tfge", "tfg", "egfr", "ckd-epi", "ckdepi"] },
  { key: "eas", label: "Sumário de urina (EAS)", group: "Urina", labKeys: [], aliases: ["eas", "urina tipo 1", "sumario de urina", "exame de urina", "fita de urina", "fita urinaria"] },
  { key: "albuminuria", label: "Albuminúria (RAC / 24h / microalbuminúria)", group: "Urina", labKeys: ["rac", "microalbuminuria", "albuminuria_24h"], aliases: ["rac", "uacr", "albuminúria", "albuminuria", "microalbuminuria", "relacao albumina"] },
  { key: "proteinuria", label: "Proteinúria (RPC / 24h / fita)", group: "Urina", labKeys: ["rpc", "proteinuria_24h"], aliases: ["proteinuria", "proteinúria", "rpc", "relacao proteina", "proteina 24"] },
  { key: "potassio", label: "Potássio", group: "Eletrólitos", labKeys: ["potassio"], aliases: ["potassio", "potássio", "k+"] },
  { key: "bicarbonato_serico", label: "Bicarbonato sérico / CO₂ total", group: "Ácido-base", labKeys: ["bicarbonato", "co2_total"], aliases: ["bicarbonato serico", "co2 total", "tco2", "co2t"] },
  { key: "gasometria", label: "Gasometria (pH, pCO₂, HCO₃ calculado)", group: "Ácido-base", labKeys: ["hco3_gasometria", "ph_arterial", "pco2", "po2"], aliases: ["gasometria", "gaso arterial", "gaso venosa", "ph arterial", "pco2"] },
  { key: "calcio", label: "Cálcio", group: "Mineral-ósseo", labKeys: ["calcio", "calcio_ionico"], aliases: ["calcio", "cálcio", "ca++"] },
  { key: "fosforo", label: "Fósforo", group: "Mineral-ósseo", labKeys: ["fosforo"], aliases: ["fosforo", "fósforo", "fosfato"] },
  { key: "pth", label: "PTH", group: "Mineral-ósseo", labKeys: ["pth"], aliases: ["pth", "paratormonio", "paratormônio"] },
  { key: "fosfatase_alcalina", label: "Fosfatase alcalina", group: "Mineral-ósseo", labKeys: ["fosfatase_alcalina"], aliases: ["fosfatase alcalina", "fa alcalina"] },
  { key: "hbsag", label: "HBsAg", group: "Sorologias", labKeys: [], aliases: ["hbsag", "hbs ag", "antigeno de superficie"], qualitative: true },
  { key: "anti_hbs", label: "Anti-HBs", group: "Sorologias", labKeys: [], aliases: ["anti-hbs", "anti hbs", "antihbs"], qualitative: true },
  { key: "anti_hcv", label: "Anti-HCV", group: "Sorologias", labKeys: [], aliases: ["anti-hcv", "anti hcv", "antihcv", "hcv"], qualitative: true },
  { key: "anti_hiv", label: "Sorologia para HIV", group: "Sorologias", labKeys: [], aliases: ["anti-hiv", "anti hiv", "sorologia hiv", "hiv"], qualitative: true },
  { key: "usg_renal", label: "Ultrassonografia renal", group: "Imagem", labKeys: [], aliases: ["usg", "ultrasson", "ecografia renal", "rins e vias"] },
];

export const PLATFORM_EXAMS_BY_KEY = new Map(PLATFORM_EXAMS.map((e) => [e.key, e]));

export type LabLite = {
  testKey: string;
  value: number;
  unit?: string | null;
  measuredAt: string;
  origin?: string | null;
  referenceRange?: string | null;
  meta?: Record<string, unknown> | null;
};

export type ExamFinding = {
  key: string;
  label: string;
  status: ResearchExamStatus;
  window: ResearchWindow;
  value: number | null;
  valueText: string | null;
  unit: string | null;
  measuredAt: string | null;
  referenceRange: string | null;
  origin: string | null;
  hemolysis: boolean;
  sourceKind: "lab" | "gasometria" | "nota" | "documento" | "perfil" | null;
  altered: boolean | null;
  evidence: string;
};

/** TFGe gravada automaticamente ao lançar creatinina — não é TFGe que o paciente trouxe. */
export function isAutoComputedTfge(lab: LabLite): boolean {
  if (lab.testKey !== "tfge" && lab.testKey !== "tfge_cistatina") return false;
  const origin = foldPt(String(lab.origin || ""));
  const meta = lab.meta || {};
  if (String(meta.basedOnTestKey || "") === "creatinina") return true;
  return /ckd-epi|calculad/.test(origin);
}

function latestLab(labs: LabLite[], keys: string[], opts?: { skipAutoTfge?: boolean }): LabLite | null {
  const set = new Set(keys);
  let hit: LabLite | null = null;
  for (const l of labs) {
    if (!set.has(l.testKey) || !Number.isFinite(l.value)) continue;
    if (opts?.skipAutoTfge && isAutoComputedTfge(l)) continue;
    if (!hit || l.measuredAt > hit.measuredAt) hit = l;
  }
  return hit;
}

export function mentionsHemolysis(text: string): boolean {
  return /\bhemol[iy]s|hemolis[ae]\b/.test(foldPt(text));
}

export function labHemolysis(lab: LabLite | null): boolean {
  if (!lab) return false;
  const blob = `${lab.origin || ""} ${lab.referenceRange || ""} ${JSON.stringify(lab.meta || {})}`;
  return mentionsHemolysis(blob);
}

const ORDERED_RE = /\b(solicitei|solicitado|pedi|pedido de exames?|requisitei|requisicao|vou pedir|orientei a trazer)\b/;
const NOT_ORDERED_RE = /\bnao\s+(foi\s+)?(solicitad[oa]|solicitei|pedi|indicar[ei]|vou pedir)\b|\bdispens(ei|ado)\s+(o\s+|a\s+)?(exame|pedido)\b|\bcontraindicad[oa]\b/;
const NA_RE = /\b(nao aplicavel|nao indicado (neste|nesse) (caso|paciente)|exame desnecessario|protocolo nao contempla)\b/;

function aliasHit(folded: string, aliases: string[]): boolean {
  return aliases.some((a) => folded.includes(foldPt(a)));
}

export type QualitativeSerology = "positivo" | "negativo" | "indeterminado";

export function parseQualitativeSerology(text: string, aliases: string[]): QualitativeSerology | null {
  const f = foldPt(text);
  for (const a of aliases) {
    const al = foldPt(a);
    const re = new RegExp(`${al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:\\-]?\\s*(nao\\s*reativo|nao\\s*reagente|reativo|reagente|positivo|negativo|indeterminado|inconclusivo)`, "i");
    const m = re.exec(f);
    if (!m) continue;
    const v = m[1];
    if (/nao|negativo/.test(v)) return "negativo";
    if (/indet|inconclus/.test(v)) return "indeterminado";
    if (/pos|reativo|reagente/.test(v)) return "positivo";
  }
  return null;
}

export type ClassifyInput = {
  def: PlatformExamDef;
  window: ResearchWindow;
  labsInWindow: LabLite[];
  labsAfterWindow: LabLite[];
  textInWindow: string;
  textAfter: string;
  docsInWindow: string;
  docsAfter: string;
  profileValue?: string | null;
  easFromNote?: boolean;
  usgFromArtifacts?: boolean;
};

function orderedWithoutResult(def: PlatformExamDef, text: string, docs: string): boolean {
  const blob = foldPt(`${text}\n${docs}`);
  if (provenNotOrdered(def, text, docs)) return false;
  if (!aliasHit(blob, def.aliases) && !/\bpedido de exames?\b/.test(blob)) return false;
  if (ORDERED_RE.test(blob) && aliasHit(blob, def.aliases)) return true;
  if (/\bpedido de exames?\b/.test(blob) && aliasHit(blob, def.aliases)) return true;
  return false;
}

function provenNotOrdered(def: PlatformExamDef, text: string, docs: string): boolean {
  const blob = foldPt(`${text}\n${docs}`);
  if (!aliasHit(blob, def.aliases)) return false;
  return NOT_ORDERED_RE.test(blob);
}

function provenNa(def: PlatformExamDef, text: string, docs: string): boolean {
  const blob = foldPt(`${text}\n${docs}`);
  if (!aliasHit(blob, def.aliases) && !NA_RE.test(blob)) return false;
  return NA_RE.test(blob) && aliasHit(blob, def.aliases);
}

export function classifyResearchExam(input: ClassifyInput): ExamFinding {
  const { def, window } = input;
  const base: ExamFinding = {
    key: def.key,
    label: def.label,
    status: "sem_informacao",
    window,
    value: null,
    valueText: null,
    unit: null,
    measuredAt: null,
    referenceRange: null,
    origin: null,
    hemolysis: false,
    sourceKind: null,
    altered: null,
    evidence: "Não há resultado nem menção suficiente para classificar o pedido.",
  };

  const skipAutoTfge = def.key === "tfge" && input.window === "primeira";
  const hit = latestLab(input.labsInWindow, def.labKeys, { skipAutoTfge });
  if (hit) {
    return {
      ...base,
      status: "disponivel",
      value: hit.value,
      valueText: String(hit.value).replace(".", ","),
      unit: hit.unit || null,
      measuredAt: hit.measuredAt,
      referenceRange: hit.referenceRange || null,
      origin: hit.origin || null,
      hemolysis: labHemolysis(hit),
      sourceKind: def.key === "gasometria" || /gaso/i.test(String(hit.origin || "")) ? "gasometria" : "lab",
      evidence: `Resultado em ${hit.measuredAt.slice(0, 10)} (chave ${hit.testKey}).`,
    };
  }

  if (def.key === "eas" && input.easFromNote) {
    return { ...base, status: "disponivel", valueText: "mencionado na evolução", sourceKind: "nota", evidence: "Sumário de urina / fita descrito na evolução da janela." };
  }
  if (def.key === "usg_renal" && input.usgFromArtifacts) {
    return { ...base, status: "disponivel", valueText: "mencionado", sourceKind: "documento", evidence: "USG renal mencionada em evolução, documento ou anexo da janela." };
  }

  if (def.qualitative) {
    const fromNote = parseQualitativeSerology(input.textInWindow, def.aliases);
    if (fromNote) {
      return { ...base, status: "disponivel", valueText: fromNote, sourceKind: "nota", evidence: `Resultado qualitativo na evolução: ${fromNote}.` };
    }
    const pv = foldPt(String(input.profileValue || ""));
    if (pv === "positivo" || pv === "negativo" || pv === "indeterminado") {
      if (window === "primeira") {
        return { ...base, status: "sem_informacao", evidence: "Há registro atual no perfil, mas a data não prova que existia na primeira consulta. Não entra como dado da chegada." };
      }
      return { ...base, status: "disponivel", valueText: pv, sourceKind: "perfil", evidence: "Campo estruturado do prontuário (registro atual; pode ter sido preenchido após a chegada)." };
    }
  }

  if (provenNa(def, input.textInWindow, input.docsInWindow)) {
    return { ...base, status: "nao_aplicavel", evidence: "Texto da janela afirma que o exame não se aplica a este paciente/protocolo." };
  }
  if (provenNotOrdered(def, input.textInWindow, input.docsInWindow)) {
    return { ...base, status: "nao_solicitado", evidence: "Texto da janela afirma que o exame não foi solicitado." };
  }
  if (orderedWithoutResult(def, input.textInWindow, input.docsInWindow)) {
    return { ...base, status: "solicitado", evidence: "Há menção de solicitação na janela, sem resultado registrado." };
  }

  const later = latestLab(input.labsAfterWindow, def.labKeys, { skipAutoTfge });
  if (window === "primeira" && later) {
    return {
      ...base,
      status: "solicitado",
      value: later.value,
      valueText: String(later.value).replace(".", ","),
      unit: later.unit || null,
      measuredAt: later.measuredAt,
      origin: later.origin || null,
      hemolysis: labHemolysis(later),
      sourceKind: "lab",
      evidence: `Sem resultado na chegada. Resultado posterior em ${later.measuredAt.slice(0, 10)} — conta como solicitado após a primeira consulta, não como exame trazido.`,
    };
  }

  if (window === "primeira" && orderedWithoutResult(def, input.textAfter, input.docsAfter)) {
    return { ...base, status: "solicitado", evidence: "Pedido aparece só depois da primeira consulta." };
  }

  return base;
}

export function classifyAllExams(input: Omit<ClassifyInput, "def">): ExamFinding[] {
  return PLATFORM_EXAMS.map((def) => classifyResearchExam({ ...input, def }));
}

/* --- Convenções analíticas (não são diagnósticos) --- */

export const K_HYPO = 3.5;
export const K_HYPER = 5.5;
export const K_ALERT_LOW = 3.0;
export const K_ALERT_HIGH = 6.0;
export const HCO3_LOW = 22;
export const PTH_HIGH = 65;

export function potassiumFlag(value: number | null): "hipocalemia" | "normal" | "hipercalemia" | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (value < K_HYPO) return "hipocalemia";
  if (value >= K_HYPER) return "hipercalemia";
  return "normal";
}

export function potassiumNeedsReview(value: number | null): boolean {
  if (value == null || !Number.isFinite(value)) return false;
  return value < K_ALERT_LOW || value >= K_ALERT_HIGH;
}

export function hco3Low(value: number | null): boolean | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value < HCO3_LOW;
}

export function pthHigh(value: number | null): boolean | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value > PTH_HIGH;
}

export type MedClassHits = {
  ieca: boolean;
  bra: boolean;
  diuretico: boolean;
  unknown: boolean;
  raw: string;
};

const IECA_RE = /\b(enalapril|captopril|ramipril|lisinopril|perindopril|benazepril|fosinopril|quinapril)\b/;
const BRA_RE = /\b(losartan[ae]?|valsartan[ae]?|telmisartan[ae]?|olmesartan[ae]?|candesartan[ae]?|irbesartan[ae]?|azilsartan[ae]?)\b/;
const DIU_RE = /\b(furosemid[ae]|hidroclorotiazid[ae]|hctz|clortalidon[ae]|espironolacton[ae]|eplerenon[ae]|indapamid[ae]|amilorid[ae]|clortalidona)\b/;

export function classifyMedications(raw: string): MedClassHits {
  const f = foldPt(raw);
  if (!f.trim()) return { ieca: false, bra: false, diuretico: false, unknown: true, raw: "" };
  return {
    ieca: IECA_RE.test(f),
    bra: BRA_RE.test(f),
    diuretico: DIU_RE.test(f),
    unknown: false,
    raw,
  };
}

export function pct(n: number, d: number): number {
  if (!d) return 0;
  return Math.round((n / d) * 1000) / 10;
}

export function fracLabel(n: number, d: number, ofWhat: string): string {
  return `${n}/${d} ${ofWhat} (${pct(n, d)}%)`;
}
