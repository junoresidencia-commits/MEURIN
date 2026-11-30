/** Rascunho local do compositor / documento avulso — o texto não some se a página recarregar. */

const DOC_PREFIX = "meurim-doc-draft:v1:";
const AVULSO_KEY = "meurim-avulso-draft:v1";

export type DocumentDraft = { title: string; body: string; at: string };
export type AvulsoDraft = {
  type: string;
  patientName: string;
  body: string;
  phone: string;
  at: string;
};

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function docKey(patientKey: string, type: string): string {
  return `${DOC_PREFIX}${String(patientKey || "").toLowerCase().trim()}:${type}`;
}

function lastTypeKey(patientKey: string): string {
  return `${DOC_PREFIX}${String(patientKey || "").toLowerCase().trim()}:lastType`;
}

export function readLastDocumentType(patientKey: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(lastTypeKey(patientKey));
  } catch {
    return null;
  }
}

export function readDocumentDraft(patientKey: string, type: string): DocumentDraft | null {
  const d = readJson<DocumentDraft>(docKey(patientKey, type));
  if (!d?.body) return null;
  return { title: String(d.title || ""), body: String(d.body), at: String(d.at || "") };
}

export function writeDocumentDraft(patientKey: string, type: string, draft: { title: string; body: string }): void {
  if (typeof window === "undefined") return;
  try {
    if (!draft.body.trim()) {
      localStorage.removeItem(docKey(patientKey, type));
      return;
    }
    localStorage.setItem(
      docKey(patientKey, type),
      JSON.stringify({ title: draft.title, body: draft.body, at: new Date().toISOString() })
    );
    localStorage.setItem(lastTypeKey(patientKey), type);
  } catch {
    /* quota / privado */
  }
}

export function clearDocumentDraft(patientKey: string, type: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(docKey(patientKey, type));
  } catch {
    /* ignore */
  }
}

export function readAvulsoDraft(): AvulsoDraft | null {
  const d = readJson<AvulsoDraft>(AVULSO_KEY);
  if (!d?.body) return null;
  return {
    type: String(d.type || "receita"),
    patientName: String(d.patientName || ""),
    body: String(d.body),
    phone: String(d.phone || ""),
    at: String(d.at || ""),
  };
}

export function writeAvulsoDraft(draft: Omit<AvulsoDraft, "at">): void {
  if (typeof window === "undefined") return;
  try {
    if (!draft.body.trim()) {
      localStorage.removeItem(AVULSO_KEY);
      return;
    }
    localStorage.setItem(AVULSO_KEY, JSON.stringify({ ...draft, at: new Date().toISOString() }));
  } catch {
    /* quota / privado */
  }
}

export function clearAvulsoDraft(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AVULSO_KEY);
  } catch {
    /* ignore */
  }
}
