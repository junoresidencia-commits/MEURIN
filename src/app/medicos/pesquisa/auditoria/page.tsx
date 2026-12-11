"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DoctorSidebar } from "@/components/DoctorSidebar";
import { DoctorMobileNav } from "@/components/DoctorMobileNav";
import { PesquisaSectionNav } from "@/components/PesquisaSectionNav";
import { RESEARCH_EXAM_STATUS_LABEL, RESEARCH_EXAM_STATUS_SHORT, RESEARCH_WINDOW_LABEL, type ResearchExamStatus } from "@/lib/research-exam-status";

type StatusCount = Record<ResearchExamStatus, number> & { label: string; key: string };
type Audit = {
  total: number;
  withFirstVisit: number;
  windows: {
    primeira: { exams: StatusCount[]; notes: string };
    acompanhamento: { exams: StatusCount[]; notes: string };
  };
  drc: { registradoSim: number; laboratorio: number; insuficiente: number };
  caveats: string[];
};

const STATUS: ResearchExamStatus[] = ["disponivel", "solicitado", "nao_solicitado", "sem_informacao", "nao_aplicavel"];

export default function AuditoriaPesquisaPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/auth").then((r) => r.json()).then((d) => {
      if (!d.doctor) { router.replace("/medicos/login"); return; }
      setReady(true);
    });
  }, [router]);

  useEffect(() => {
    if (!ready) return;
    setLoading(true);
    fetch("/api/pesquisa/plataforma/auditoria")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Falha na auditoria.");
        setAudit(d);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "Erro"))
      .finally(() => setLoading(false));
  }, [ready]);

  if (!ready) return <div className="mx-auto max-w-6xl px-5 py-20 text-[var(--text-muted)]">Carregando…</div>;

  return (
    <div className="flex min-h-screen bg-[var(--bg)]">
      <DoctorSidebar />
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-5 pb-28 pt-8 lg:pb-8">
          <p className="text-sm font-semibold text-[var(--gold)]">
            <Link href="/medicos/pesquisa" className="hover:underline">Pesquisa Científica</Link> › Auditoria
          </p>
          <h1 className="font-display mt-1 text-3xl font-extrabold text-[var(--text)]">Auditoria do banco</h1>
          <p className="mt-1 max-w-3xl text-sm text-[var(--text-muted)]">
            Contagem dos prontuários deste médico, com a primeira consulta separada do acompanhamento.
            Ausência de exame no prontuário não é classificada como “não solicitado”.
          </p>
          <PesquisaSectionNav />

          {loading && <p className="text-sm text-[var(--text-muted)]">Lendo prontuários, evoluções e exames…</p>}
          {err && <p className="text-sm text-[var(--danger)]">{err}</p>}

          {audit && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Metric n={audit.total} label="Pacientes cadastrados" />
                <Metric n={audit.withFirstVisit} label="Com âncora de 1ª consulta" />
                <Metric n={audit.drc.registradoSim} label="DRC registrada no prontuário" />
                <Metric n={audit.drc.laboratorio} label="Critério laboratorial compatível" />
              </div>
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                DRC laboratorial não confirma o diagnóstico. {audit.drc.insuficiente} paciente(s) sem DRC registrada e sem critério laboratorial suficiente.
              </p>

              <WindowTable title={RESEARCH_WINDOW_LABEL.primeira} note={audit.windows.primeira.notes} exams={audit.windows.primeira.exams} total={audit.total} />
              <WindowTable title={RESEARCH_WINDOW_LABEL.acompanhamento} note={audit.windows.acompanhamento.notes} exams={audit.windows.acompanhamento.exams} total={audit.total} />

              <div className="mt-4 space-y-1">
                {audit.caveats.map((c) => (
                  <p key={c} className="text-xs text-amber-900">{c}</p>
                ))}
              </div>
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

function WindowTable({ title, note, exams, total }: { title: string; note: string; exams: StatusCount[]; total: number }) {
  return (
    <div className="panel mt-6 overflow-x-auto">
      <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">{title}</p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{note}</p>
      <table className="mt-3 min-w-[860px] w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
            <th className="py-2 pr-3">Exame</th>
            {STATUS.map((s) => (
              <th key={s} className="py-2 pr-3" title={RESEARCH_EXAM_STATUS_LABEL[s]}>{RESEARCH_EXAM_STATUS_SHORT[s]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {exams.map((e) => (
            <tr key={e.key} className="border-t border-[var(--border)]">
              <td className="py-2 pr-3 font-semibold">{e.label}</td>
              {STATUS.map((s) => (
                <td key={s} className="py-2 pr-3">
                  {e[s]}
                  <span className="block text-[10px] text-[var(--text-muted)]">{total ? `${Math.round((e[s] / total) * 1000) / 10}% de ${total}` : ""}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
