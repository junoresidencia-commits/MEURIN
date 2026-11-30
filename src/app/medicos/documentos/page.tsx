"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TemplatePicker } from "@/components/TemplatePicker";
import { fetchPdfBlob } from "@/lib/doc-pdf-client";
import { FriendlyError, toFriendlyMessage, encodePatientParam } from "@/lib/user-errors";
import { SignDocumentPanel } from "@/components/SignDocumentFlow";
import { extractPrescriptionLines } from "@/lib/prescription-meds";
import { clearAvulsoDraft, readAvulsoDraft, writeAvulsoDraft } from "@/lib/document-draft";

type Doctor = {
  name: string;
  crm?: string;
  specialty?: string;
  rqe?: string;
  clinic?: string;
};

type Letterhead = { id: string; name: string; isDefault: boolean; active: boolean };

type DocType = "receita" | "exame" | "relatorio";

type AvulsoDoc = {
  id: string;
  type: string;
  title: string;
  createdAt: string;
  pdfUrl: string | null;
  linked: boolean;
  patientKey: string;
  meds: string[];
  summary: string;
};

const TYPE_LABEL: Record<DocType, string> = {
  receita: "Receita médica",
  exame: "Solicitação de exames",
  relatorio: "Relatório médico",
};

const PLACEHOLDER: Record<DocType, string> = {
  receita: "Um item por linha. Ex.:\nLosartana 50mg — 1 comprimido pela manhã\nDapagliflozina 10mg — 1 comprimido ao dia",
  exame: "Um exame por linha. Ex.:\nCreatinina e ureia\nRelação albumina/creatinina (RAC)\nHemograma, potássio, HbA1c",
  relatorio: "Escreva o relatório médico.",
};

const NO_LETTERHEAD = "__none__";

export default function DocumentoAvulsoPage() {
  const router = useRouter();
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<DocType>("receita");
  const [patientName, setPatientName] = useState("");
  const [body, setBody] = useState("");
  const [phone, setPhone] = useState("");
  const [letterheads, setLetterheads] = useState<Letterhead[]>([]);
  const [letterheadId, setLetterheadId] = useState<string>(NO_LETTERHEAD);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [history, setHistory] = useState<AvulsoDoc[]>([]);
  const [draftHint, setDraftHint] = useState("");
  const [draftReady, setDraftReady] = useState(false);

  useEffect(() => {
    (async () => {
      const [auth, lh] = await Promise.all([
        fetch("/api/auth").then((r) => r.json()),
        fetch("/api/doctor/letterheads").then((r) => r.json()).catch(() => ({ letterheads: [] })),
      ]);
      if (!auth.doctor) {
        router.replace("/medicos/login");
        return;
      }
      setDoctor(auth.doctor);
      const list: Letterhead[] = (lh.letterheads || []).filter((l: Letterhead) => l.active);
      setLetterheads(list);
      const def = list.find((l) => l.isDefault) || list[0];
      setLetterheadId(def ? def.id : NO_LETTERHEAD);
      const draft = readAvulsoDraft();
      if (draft?.body) {
        if (draft.type === "receita" || draft.type === "exame" || draft.type === "relatorio") {
          setType(draft.type);
        }
        setPatientName(draft.patientName || "");
        setBody(draft.body);
        setPhone(draft.phone || "");
        setDraftHint("Rascunho recuperado — o texto da receita não se perdeu.");
      }
      setLoading(false);
      setDraftReady(true);
    })();
  }, [router]);

  useEffect(() => {
    fetch("/api/documents/avulso", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => setHistory(Array.isArray(d.documents) ? d.documents : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    writeAvulsoDraft({ type, patientName, body, phone });
  }, [draftReady, type, patientName, body, phone]);

  const dateLabel = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  const credential = doctor ? [doctor.crm, doctor.rqe ? `RQE ${doctor.rqe}` : ""].filter(Boolean).join(" · ") : "";

  async function generatePdf() {
    if (!doctor || !body.trim()) return;
    setBusy(true);
    setError("");
    setSavedNote("");
    try {
      const res = await fetch("/api/documents/avulso", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          type,
          title: TYPE_LABEL[type],
          content: body,
          patientName: patientName.trim(),
          letterheadId: letterheadId === NO_LETTERHEAD ? "" : letterheadId,
        }),
      });
      const blob = await fetchPdfBlob(res);
      if (pdfUrl?.startsWith("blob:")) URL.revokeObjectURL(pdfUrl);
      const url = URL.createObjectURL(blob);
      setPdfBlob(blob);
      setPdfUrl(url);
      const docId = res.headers.get("x-meurim-document-id");
      const linked = res.headers.get("x-meurim-linked") === "1";
      const patientKey = res.headers.get("x-meurim-patient-key") || "";
      setSavedId(docId);
      const meds = type === "receita" ? extractPrescriptionLines(body) : [];
      if (res.headers.get("x-meurim-warning") === "persist-failed") {
        setSavedNote("PDF gerado, mas não deu para gravar no histórico. Tente gerar de novo.");
      } else if (linked && patientKey) {
        setSavedNote(
          meds.length
            ? `Salvo no prontuário. Receita: ${meds.join(" · ")}.`
            : "Documento salvo no prontuário deste paciente."
        );
      } else {
        setSavedNote(
          meds.length
            ? `Documento salvo. Receita: ${meds.join(" · ")}. Fica neste histórico${patientName.trim() ? " (nome não bateu com um cadastro único)" : ""}.`
            : "Documento salvo neste histórico. Informe o nome completo do paciente para ir ao prontuário."
        );
      }
      clearAvulsoDraft();
      const hist = await fetch("/api/documents/avulso", { credentials: "include" }).then((r) => r.json()).catch(() => null);
      if (hist && Array.isArray(hist.documents)) setHistory(hist.documents);
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened) {
        const a = document.createElement("a");
        a.href = url;
        a.download = `${type}-meu-rim.pdf`;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (e) {
      setError(toFriendlyMessage(e instanceof Error ? new FriendlyError(e.message) : e, "Não foi possível gerar o documento. Tente novamente."));
    } finally {
      setBusy(false);
    }
  }

  function shareWhatsApp() {
    const digits = phone.replace(/\D/g, "");
    const withCountry = digits.length >= 12 ? digits : digits ? `55${digits}` : "";
    const msg = `${TYPE_LABEL[type]} — ${doctor?.name || "Meu Rim"}${patientName ? ` para ${patientName}` : ""}:\n\n${body}`;
    const url = withCountry
      ? `https://wa.me/${withCountry}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  if (loading || !doctor) {
    return <div className="mx-auto max-w-2xl px-5 py-20 text-[var(--text-muted)]">Carregando…</div>;
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <Link href="/medicos/painel" className="text-sm font-semibold text-[var(--gold)]">← Painel</Link>
      <h1 className="font-display mt-3 text-3xl font-extrabold text-[var(--text)]">Documento avulso</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Gere uma receita, pedido de exame ou relatório rápido. O PDF fica salvo neste histórico; se o nome bater com
        um paciente seu, a receita entra no prontuário com os remédios identificados.
      </p>
      {draftHint && <p className="mt-2 text-sm font-semibold text-[var(--gold)]">{draftHint}</p>}

      {letterheads.length === 0 && (
        <div className="panel mt-6 border-[var(--border-gold)] bg-[var(--gold-soft)]">
          <p className="font-semibold text-[var(--text)]">Adicione seu papel timbrado</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Envie o seu receituário (PDF, PNG ou JPG) uma vez e ele será usado em todos os documentos. Sem timbrado, o
            documento sai em papel branco com o seu nome no cabeçalho.
          </p>
          <Link href="/medicos/configuracoes/documentos" className="btn-gold mt-3 inline-block">Adicionar papel timbrado →</Link>
        </div>
      )}

      <div className="panel mt-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          {(["receita", "exame", "relatorio"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`rounded-full px-3 py-1.5 text-sm font-bold transition ${type === t ? "bg-[var(--gold)] text-white" : "border border-[var(--border)] bg-white text-[var(--text-soft)]"}`}
            >
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">Papel timbrado</span>
          <select className="input-field" value={letterheadId} onChange={(e) => setLetterheadId(e.target.value)}>
            {letterheads.map((l) => (
              <option key={l.id} value={l.id}>{l.name}{l.isDefault ? " (padrão)" : ""}</option>
            ))}
            <option value={NO_LETTERHEAD}>Sem papel timbrado (papel branco)</option>
          </select>
          <span className="mt-1 block text-xs text-[var(--text-muted)]">
            Gerencie seus papéis em{" "}
            <Link href="/medicos/configuracoes/documentos" className="font-semibold text-[var(--gold)]">Configurações › Papéis timbrados</Link>.
          </span>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">Nome do paciente (opcional)</span>
          <input className="input-field" value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Deixe em branco se não quiser identificar" />
        </label>
        <TemplatePicker type={type} currentText={body} onApply={setBody} patientName={patientName} />
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">Conteúdo</span>
          <textarea className="input-field min-h-[160px]" value={body} onChange={(e) => setBody(e.target.value)} placeholder={PLACEHOLDER[type]} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">WhatsApp do paciente (opcional, para enviar)</span>
          <input className="input-field" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Ex.: 73999998888" />
        </label>
        {error && <p className="text-sm font-semibold text-[var(--danger)]">{error}</p>}
        {savedNote && <p className="text-sm font-semibold text-[var(--gold)]">{savedNote}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-gold" onClick={() => void generatePdf()} disabled={busy || !body.trim()} aria-busy={busy}>
            {busy ? "Preparando documento…" : "Gerar PDF e salvar"}
          </button>
          <button type="button" className="btn-ghost" onClick={shareWhatsApp} disabled={!body.trim()}>Enviar no WhatsApp</button>
        </div>
        {pdfBlob && (
          <SignDocumentPanel
            pdfBlob={pdfBlob}
            pdfHref={savedId ? `/api/documents/${savedId}/pdf` : pdfUrl}
            documentType={type}
            title={TYPE_LABEL[type]}
            filename={`${type}-meu-rim.pdf`}
          />
        )}
      </div>

      {/* Prévia do texto (o PDF final sai sobre o papel timbrado selecionado). */}
      <p className="mt-6 text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Prévia do conteúdo</p>
      <div className="mt-3 rounded-[16px] border border-[var(--border)] bg-white p-8 shadow-[var(--shadow)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
          <div>
            <p className="font-display text-lg font-extrabold text-[var(--text)]">{doctor.name}</p>
            <p className="text-xs text-[var(--text-muted)]">{[doctor.specialty, credential].filter(Boolean).join(" — ")}</p>
          </div>
          <p className="text-xs text-[var(--text-muted)]">{dateLabel}</p>
        </div>
        {patientName.trim() && (
          <p className="mt-4 text-sm text-[var(--text-soft)]">Paciente: <b className="text-[var(--text)]">{patientName.trim()}</b></p>
        )}
        <h2 className="mt-6 text-center text-xl font-extrabold uppercase tracking-wide text-[var(--text)]">{TYPE_LABEL[type]}</h2>
        <div className="mt-6 min-h-[120px] whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--text)]">
          {body || <span className="text-[var(--text-muted)]">O conteúdo aparecerá aqui…</span>}
        </div>
        <p className="mt-8 text-center text-[11px] text-[var(--text-muted)]">
          Prévia apenas do texto. Clique em <b>Gerar PDF e salvar</b> para o documento final sobre o seu papel timbrado.
        </p>
      </div>

      <p className="mt-8 text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Documentos recentes</p>
      {history.length === 0 && (
        <p className="mt-2 text-sm text-[var(--text-muted)]">Nenhum documento salvo ainda. Ao gerar o PDF, ele fica aqui.</p>
      )}
      <div className="mt-3 space-y-2">
        {history.map((d) => (
          <div key={d.id} className="panel flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-[var(--text)]">{d.title}</p>
              <p className="text-xs text-[var(--text-muted)]">
                {TYPE_LABEL[d.type as DocType] || d.type}
                {" · "}
                {new Date(d.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                {" · "}
                {d.linked ? "No prontuário" : "Avulso"}
              </p>
              {(d.summary || d.meds?.length) ? (
                <p className="mt-1 text-sm text-[var(--text-soft)]">{d.summary || d.meds.join(" · ")}</p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {d.linked && (
                <Link href={`/medicos/paciente/${encodePatientParam(d.patientKey)}?tab=documentos`} className="text-sm font-semibold text-[var(--gold)]">
                  Prontuário
                </Link>
              )}
              {d.pdfUrl && (
                <a href={d.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-[var(--gold)]">
                  Abrir PDF →
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
