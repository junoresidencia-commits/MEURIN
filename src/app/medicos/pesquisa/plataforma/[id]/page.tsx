"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { DoctorSidebar } from "@/components/DoctorSidebar";
import { DoctorMobileNav } from "@/components/DoctorMobileNav";
import { PesquisaSectionNav } from "@/components/PesquisaSectionNav";
import { ResearchGovernancePanel } from "@/components/ResearchGovernancePanel";
import { emptyProtocol, type ResearchConsent, type ResearchProtocol } from "@/lib/research-governance";
import {
  RESEARCH_EXAM_STATUS_LABEL,
  RESEARCH_EXAM_STATUS_SHORT,
  RESEARCH_WINDOW_LABEL,
  type ResearchExamStatus,
  type ResearchWindow,
} from "@/lib/research-exam-status";
import { catalogStudyId, type CatalogStudyDef } from "@/lib/research-catalog";
import { CHART_WINDOW_FEATURES, chartFixHref, chartWindowName } from "@/lib/research-missing";

type StatusCount = Record<ResearchExamStatus, number> & { label: string; key: string };
type Metric = { key: string; label: string; n: number; denom: number; denomLabel: string; pct: number; text: string };
type Panel = {
  catalog: CatalogStudyDef;
  total: number;
  evaluated: number;
  eligible: number;
  ineligible: number;
  insufficient: number;
  ineligibleReasons: Record<string, number>;
  metrics: Metric[];
  exams: { window: ResearchWindow; counts: StatusCount[] }[];
  tables: { title: string; rows: { label: string; n: number; denom: number; pct: number; text: string }[] }[];
  patients: Record<string, unknown>[];
  caveats: string[];
  exportStudyId: string;
  export?: { ok: boolean; reason: string };
};

const STATUS: ResearchExamStatus[] = ["disponivel", "solicitado", "nao_solicitado", "sem_informacao", "nao_aplicavel"];
export default function PlataformaEstudoPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = Array.from([params.id]).flat()[0];

  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [anonymize, setAnonymize] = useState(true);
  const [regionOnly, setRegionOnly] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [err, setErr] = useState("");
  const [protocol, setProtocol] = useState<ResearchProtocol>(emptyProtocol(catalogStudyId(id || ""), ""));
  const [consents, setConsents] = useState<ResearchConsent[]>([]);
  const [gate, setGate] = useState({ ok: false, reason: "" });
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth").then((r) => r.json()).then((d) => {
      if (!d.doctor) { router.replace("/medicos/login"); return; }
      setReady(true);
    });
  }, [router]);

  const loadGov = useCallback(async () => {
    if (!id) return;
    const res = await fetch(`/api/pesquisa/plataforma/${id}/governance`);
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setProtocol(d.protocol || emptyProtocol(catalogStudyId(id), ""));
      setConsents(d.consents || []);
      setGate(d.export || { ok: false, reason: "" });
    }
  }, [id]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setErr("");
    try {
      const q = new URLSearchParams();
      q.set("anonymize", anonymize ? "1" : "0");
      if (regionOnly) q.set("regiao", "1");
      const res = await fetch(`/api/pesquisa/plataforma/${id}?${q}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Não foi possível montar o estudo.");
      setPanel(d);
      if (d.export) setGate(d.export);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro");
    } finally {
      setLoading(false);
    }
  }, [id, anonymize, regionOnly]);

  useEffect(() => {
    if (!ready) return;
    void load();
    void loadGov();
  }, [ready, load, loadGov]);

  function openChart(patientId: string) {
    const href = chartFixHref(patientId, []);
    const opened = window.open(href, chartWindowName(patientId), CHART_WINDOW_FEATURES);
    if (!opened) window.open(href, "_blank", "noopener,noreferrer");
    else opened.focus();
  }

  function exportRows(): (string | number)[][] {
    if (!panel) return [];
    const skip = new Set(["id", "nome"]);
    const keys = Object.keys(panel.patients[0] || {}).filter((k) => !skip.has(k));
    const header = keys;
    const rows = panel.patients.map((p) => keys.map((k) => (p[k] == null ? "" : String(p[k]))));
    return [header, ...rows];
  }

  async function allowExport(format: string, rowCount: number) {
    const res = await fetch(`/api/pesquisa/plataforma/${id}/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, rowCount }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "Exportação bloqueada pela governança.");
  }

  async function exportCsv() {
    try {
      const rows = exportRows();
      await allowExport("csv", Math.max(0, rows.length - 1));
      const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
      const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `estudo-${id}-anonimizado.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Exportação bloqueada.");
    }
  }

  async function exportXlsx() {
    try {
      const rows = exportRows();
      await allowExport("xlsx", Math.max(0, rows.length - 1));
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Estudo");
      XLSX.writeFile(wb, `estudo-${id}-anonimizado.xlsx`);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Exportação bloqueada.");
    }
  }

  async function saveCopy() {
    if (!panel) return;
    const res = await fetch("/api/pesquisa/studies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: panel.catalog.type,
        title: `${panel.catalog.letter}. ${panel.catalog.title}`,
        question: panel.catalog.question,
        filters: [],
        variables: ["idade", "sexo", "drc", "estagio_g", "categoria_a"],
      }),
    });
    const d = await res.json();
    if (res.ok) router.push(`/medicos/pesquisa/estudos/${d.study.id}`);
    else window.alert(d.error || "Não foi possível copiar.");
  }

  const selected = panel?.patients.find((p) => String(p.codigo) === open) || null;

  if (!ready) return <div className="mx-auto max-w-6xl px-5 py-20 text-[var(--text-muted)]">Carregando…</div>;

  return (
    <div className="flex min-h-screen bg-[var(--bg)]">
      <DoctorSidebar />
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-5 pb-28 pt-8 lg:pb-8">
          <p className="text-sm font-semibold text-[var(--gold)]">
            <Link href="/medicos/pesquisa" className="hover:underline">Pesquisa Científica</Link> › Catálogo › Estudo {panel?.catalog.letter || ""}
          </p>
          <h1 className="font-display mt-1 text-3xl font-extrabold text-[var(--text)]">{panel?.catalog.title || "Estudo"}</h1>
          <p className="mt-1 max-w-3xl text-sm text-[var(--text-muted)]">{panel?.catalog.question}</p>
          <PesquisaSectionNav />

          <div className="panel space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">População desta pesquisa</p>
            <label className="flex items-center gap-2 text-sm text-[var(--text-soft)]">
              <input type="checkbox" checked={anonymize} onChange={(e) => setAnonymize(e.target.checked)} />
              Códigos anonimizados na tela (exportação científica sempre sem nome)
            </label>
            <label className="flex items-center gap-2 text-sm text-[var(--text-soft)]">
              <input type="checkbox" checked={regionOnly} onChange={(e) => setRegionOnly(e.target.checked)} />
              Recorte operacional Irecê e região (não é prevalência municipal)
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-gold" onClick={load} disabled={loading}>{loading ? "Montando coorte…" : "Atualizar"}</button>
              <button type="button" className="btn-ghost" onClick={saveCopy}>Copiar para meus estudos</button>
            </div>
            {err && <p className="text-sm text-[var(--danger)]">{err}</p>}
          </div>

          {panel && (
            <>
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Metric n={panel.evaluated} label="Avaliados" />
                <Metric n={panel.eligible} label="Elegíveis" />
                <Metric n={panel.ineligible} label="Não elegíveis" />
                <Metric n={panel.insufficient} label="Dados insuficientes" />
                <Metric n={panel.total} label="Banco do médico" />
              </div>

              <div className="panel mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Inclusão</p>
                  <ul className="mt-2 list-disc pl-5 text-sm text-[var(--text-soft)]">
                    {panel.catalog.inclusion.map((x) => <li key={x}>{x}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Exclusão</p>
                  <ul className="mt-2 list-disc pl-5 text-sm text-[var(--text-soft)]">
                    {panel.catalog.exclusion.map((x) => <li key={x}>{x}</li>)}
                  </ul>
                </div>
              </div>

              {Object.keys(panel.ineligibleReasons).length > 0 && (
                <div className="panel mt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Motivos de não elegibilidade</p>
                  {Object.entries(panel.ineligibleReasons).map(([k, n]) => (
                    <p key={k} className="mt-1 text-sm text-[var(--text-soft)]">{n} — {k}</p>
                  ))}
                </div>
              )}

              <div className="panel mt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Resultados (denominador explícito)</p>
                <div className="mt-3 space-y-3">
                  {panel.metrics.map((m) => (
                    <div key={m.key}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="font-semibold text-[var(--text-soft)]">{m.label}</span>
                        <span className="text-[var(--text-muted)]">{m.text}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--bg-soft)]">
                        <div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${Math.min(100, m.pct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {panel.exams.map((block) => (
                <div key={block.window} className="panel mt-4 overflow-x-auto">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Exames — {RESEARCH_WINDOW_LABEL[block.window]}</p>
                  <table className="mt-3 min-w-[860px] w-full text-left text-sm">
                    <thead>
                      <tr className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="py-2 pr-3">Exame</th>
                        {STATUS.map((s) => <th key={s} className="py-2 pr-3" title={RESEARCH_EXAM_STATUS_LABEL[s]}>{RESEARCH_EXAM_STATUS_SHORT[s]}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {block.counts.map((e) => (
                        <tr key={e.key} className="border-t border-[var(--border)]">
                          <td className="py-2 pr-3 font-semibold">{e.label}</td>
                          {STATUS.map((s) => (
                            <td key={s} className="py-2 pr-3">
                              {e[s]}
                              <span className="block text-[10px] text-[var(--text-muted)]">
                                {panel.eligible ? `${Math.round((e[s] / panel.eligible) * 1000) / 10}% de ${panel.eligible} elegíveis` : ""}
                              </span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

              {panel.tables.map((t) => (
                <div key={t.title} className="panel mt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">{t.title}</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {t.rows.map((r) => (
                      <li key={r.label} className="flex justify-between gap-2">
                        <span>{r.label}</span>
                        <span className="text-[var(--text-muted)]">{r.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              <div className="panel mt-4 overflow-x-auto">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Lista dos pacientes elegíveis</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-ghost text-sm" onClick={exportCsv}>Exportar CSV anonimizado</button>
                    <button type="button" className="btn-gold text-sm" onClick={exportXlsx}>Exportar Excel anonimizado</button>
                  </div>
                </div>
                <table className="min-w-[720px] w-full text-left text-sm">
                  <thead>
                    <tr className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="py-2 pr-3">Código</th>
                      <th className="py-2 pr-3">Município</th>
                      <th className="py-2 pr-3">G / A</th>
                      <th className="py-2 pr-3">DRC</th>
                      <th className="py-2 pr-3">Prontuário</th>
                    </tr>
                  </thead>
                  <tbody>
                    {panel.patients.map((p) => (
                      <tr key={String(p.codigo)} className="border-t border-[var(--border)]">
                        <td className="py-2 pr-3 font-semibold">
                          <button type="button" className="text-left" onClick={() => setOpen(open === String(p.codigo) ? null : String(p.codigo))}>
                            {anonymize ? String(p.codigo) : String(p.nome || p.codigo)}
                          </button>
                        </td>
                        <td className="py-2 pr-3">{String(p.municipio || "—")}</td>
                        <td className="py-2 pr-3">{String(p.estagio_g)} · {String(p.categoria_a)}</td>
                        <td className="py-2 pr-3">{String(p.drc_registrado)}</td>
                        <td className="py-2 pr-3">
                          <button type="button" className="text-sm font-semibold text-[var(--gold)]" onClick={() => openChart(String(p.id))}>
                            Abrir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selected && (
                <div className="panel mt-4 text-sm">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Ficha</p>
                  <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap text-xs text-[var(--text-soft)]">
                    {JSON.stringify(selected, null, 2)}
                  </pre>
                </div>
              )}

              <div className="mt-4 space-y-1">
                {panel.caveats.map((c) => <p key={c} className="text-xs text-amber-900">{c}</p>)}
              </div>

              <ResearchGovernancePanel
                studyId={panel.exportStudyId}
                protocol={protocol}
                consents={consents}
                gate={gate}
                onRefresh={loadGov}
                apiBase={`/api/pesquisa/plataforma/${id}`}
              />
            </>
          )}
        </div>
      </div>
      <DoctorMobileNav />
    </div>
  );
}

function Metric({ n, label }: { n: number; label: string }) {
  return (
    <div className="panel text-center">
      <p className="font-display text-3xl font-extrabold text-[var(--text)]">{n}</p>
      <p className="text-xs text-[var(--text-muted)]">{label}</p>
    </div>
  );
}
