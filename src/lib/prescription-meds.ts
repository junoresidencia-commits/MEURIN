/** Linhas de uma receita: o que o médico receitou, sem inventar nome de fármaco. */

const SKIP =
  /^(uso\s+cont[ií]nuo|quantidade\s*:|orienta[cç][oõ]es\s*:|posologia\s*:|via\s*:|dose\s*:|frequ[eê]ncia\s*:|dura[cç][aã]o\s*:|apresenta[cç][aã]o\s*:|aten[cç][aã]o\s*:|cid-?10|rp\s*$|uso\s+interno|uso\s+externo|receita\s+m[eé]dica)/i;

const POSOLOGY =
  /^(?:(?:\d+(?:[.,]\d+)?\s*)?(?:cp\b|comp(?:rimid|\b)|c[aá]psul|gota|ml\b|unid|aplic|sach[eê]|ampola)|tomar\b|usar\b|aplicar\b)/i;

export function foldMed(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function cleanLine(raw: string): string {
  return raw.replace(/^[•\-*\d.)\s]+/, "").replace(/\s+/g, " ").trim();
}

function isMedLine(s: string): boolean {
  return Boolean(s) && s.length >= 3 && s.length <= 140 && !SKIP.test(s) && !POSOLOGY.test(s);
}

/** Primeira linha de cada item da receita (medicamento + apresentação). */
export function extractPrescriptionLines(body: string): string[] {
  const text = String(body || "").trim();
  if (!text) return [];

  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  if (blocks.length > 1) {
    const fromBlocks = blocks
      .map((block) => block.split("\n").map(cleanLine).find(isMedLine) || "")
      .filter(Boolean);
    if (fromBlocks.length) return uniqueLines(fromBlocks).slice(0, 24);
  }

  const numbered = [...text.matchAll(/^\s*\d+[.)]\s+(.+)$/gm)]
    .map((m) => cleanLine(m[1] || ""))
    .filter(isMedLine);
  if (numbered.length) return uniqueLines(numbered).slice(0, 24);

  return uniqueLines(text.split("\n").map(cleanLine).filter(isMedLine)).slice(0, 24);
}

function uniqueLines(lines: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    const k = foldMed(line);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(line);
  }
  return out;
}

function drugKey(line: string): string {
  const head = foldMed(line.split(/[—\-–,]/)[0] || line);
  return head.replace(/(\d+)\s+(mg|mcg|µg|ug|g|ml|ui|unid|%)\b/g, "$1$2").slice(0, 48);
}

/** Junta a lista atual com o que a receita trouxe, sem duplicar o mesmo medicamento. */
export function mergeMedicationText(current: string | null | undefined, incoming: string[]): string {
  const have = String(current || "")
    .split(/\n|;/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const keys = new Set(have.map(drugKey).filter(Boolean));
  const out = [...have];
  for (const line of incoming) {
    const k = drugKey(line);
    if (!k || keys.has(k)) continue;
    keys.add(k);
    out.push(line);
  }
  return out.join("\n");
}

export function prescriptionSummary(body: string, max = 3): string {
  const lines = extractPrescriptionLines(body);
  if (!lines.length) return "";
  const head = lines.slice(0, max).join(" · ");
  return lines.length > max ? `${head} …` : head;
}

export function isAvulsoPatientKey(key: string | null | undefined): boolean {
  return String(key || "").toLowerCase().startsWith("avulso:");
}

function foldName(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Liga o nome digitado no avulso a um cadastro deste médico — só se for inequívoco. */
export function matchDoctorPatient<T extends { name: string; email?: string | null }>(
  patients: T[],
  name: string
): T | null {
  const raw = String(name || "").trim();
  if (!raw) return null;
  if (raw.includes("@")) {
    const email = raw.toLowerCase();
    const byEmail = patients.filter((p) => (p.email || "").toLowerCase() === email);
    if (byEmail.length === 1) return byEmail[0];
  }
  const q = foldName(raw);
  if (!q || q.length < 3) return null;
  const exact = patients.filter((p) => foldName(p.name) === q);
  if (exact.length === 1) return exact[0];
  const contains = patients.filter((p) => {
    const n = foldName(p.name);
    return n.includes(q) || q.includes(n);
  });
  if (contains.length === 1) return contains[0];
  return null;
}
