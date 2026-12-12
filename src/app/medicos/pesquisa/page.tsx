"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DoctorSidebar } from "@/components/DoctorSidebar";
import { DoctorMobileNav } from "@/components/DoctorMobileNav";
import { PesquisaSectionNav } from "@/components/PesquisaSectionNav";
import { STUDY_TYPE_LABEL, STUDY_STATUS_LABEL, studyNextAction, studyBucket, type StudyLite } from "./studyMeta";

type CaseLite = { id: string; patientName: string; categories: string[]; updatedAt: string };

export default function PesquisaHubPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [studies, setStudies] = useState<StudyLite[]>([]);
  const [cases, setCases] = useState<CaseLite[]>([]);

  useEffect(() => {
    fetch("/api/auth").then((r) => r.json()).then((d) => {
      if (!d.doctor) { router.replace("/medicos/login"); return; }
      setReady(true);
      fetch("/api/pesquisa/studies").then((r) => r.json()).then((x) => setStudies(x.studies || [])).catch(() => {});
      fetch("/api/pesquisa/cases").then((r) => r.json()).then((x) => setCases(x.cases || [])).catch(() => {});
    });
  }, [router]);

  if (!ready) return <div className="mx-auto max-w-4xl px-5 py-20 text-[var(--text-muted)]">Carregando…</div>;

  const rascunhos = studies.filter((s) => studyBucket(s.status) === "rascunho");
  const andamento = studies.filter((s) => studyBucket(s.status) === "andamento");
  const concluidos = studies.filter((s) => studyBucket(s.status) === "concluido");

  return (
    <div className="flex min-h-screen bg-[var(--bg)]">
      <DoctorSidebar />
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-4xl px-5 pb-28 pt-8 lg:pb-8">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[var(--gold)]">Produção científica</p>
              <h1 className="font-display mt-1 text-3xl font-extrabold text-[var(--text)]">Pesquisa Científica</h1>
              <p className="mt-1 max-w-xl text-sm text-[var(--text-muted)]">
                Do caso interessante ao banco de dados, análise e exportação — tudo a partir dos seus próprios pacientes.
                A plataforma organiza e calcula; nunca inventa dados.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/medicos/pesquisa/estudos" className="btn-ghost">Meus estudos</Link>
              <Link href="/medicos/pesquisa/estudos" className="btn-gold">+ Novo estudo</Link>
            </div>
          </div>

          <PesquisaSectionNav />

          <CatalogAndAsk />

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric n={cases.length} label="Casos interessantes" />
            <Metric n={studies.length} label="Estudos" />
            <Metric n={andamento.length} label="Em andamento" />
            <Metric n={concluidos.length} label="Concluídos" />
          </div>

          <div className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Meus estudos</p>
                <h2 className="font-display text-xl font-extrabold text-[var(--text)]">Lista dos estudos</h2>
              </div>
              <Link href="/medicos/pesquisa/estudos" className="text-sm font-semibold text-[var(--gold)]">Ver todos →</Link>
            </div>
            {studies.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-muted)]">Nenhum estudo ainda. Crie o primeiro em “+ Novo estudo”.</p>
            ) : (
              <div className="mt-4 space-y-5">
                <StudyGroup title="Rascunhos" items={rascunhos} />
                <StudyGroup title="Em andamento" items={andamento} />
                <StudyGroup title="Concluídos" items={concluidos} />
              </div>
            )}
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <Link href="/medicos/pesquisa/casos" className="panel block transition hover:border-[var(--border-gold)]">
              <p className="font-display text-lg font-bold text-[var(--text)]">Casos interessantes</p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">Pacientes marcados para estudo, aula ou relato.</p>
            </Link>
            <Link href="/medicos/pesquisa/ideias" className="panel block transition hover:border-[var(--border-gold)]">
              <p className="font-display text-lg font-bold text-[var(--text)]">Ideias encontradas</p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">Sugestões de estudo a partir dos seus dados reais.</p>
            </Link>
            <Link href="/medicos/pesquisa/coorte" className="panel block transition hover:border-[var(--border-gold)]">
              <p className="font-display text-lg font-bold text-[var(--text)]">Construtor de coortes</p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">Filtre pacientes e gere estatística descritiva.</p>
            </Link>
            <Link href="/medicos/pesquisa/dicionario" className="panel block border-dashed transition hover:border-[var(--border-gold)]">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Atalho</p>
              <p className="font-display text-lg font-bold text-[var(--text)]">Dicionário de dados</p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">Definição de cada variável do banco.</p>
            </Link>
          </div>

          <p className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--gold-soft)]/40 px-4 py-3 text-xs text-[var(--text-muted)]">
            Privacidade e ética: o banco científico é anonimizado (P0001…) e separado dos dados identificáveis do prontuário.
            A anonimização não substitui consentimento, aprovação de CEP/CONEP quando aplicável, nem autorização para uso de imagens.
            Cada médico vê apenas os seus próprios pacientes e estudos. Exportar arquivo exige governança (CEP ou dispensa).
          </p>
        </div>
      </div>
      <DoctorMobileNav />
    </div>
  );
}

function StudyGroup({ title, items }: { title: string; items: StudyLite[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{title}</p>
      <div className="mt-2 grid gap-2">
        {items.map((s) => {
          const next = studyNextAction(s.status);
          const updated = s.updatedAt || s.createdAt;
          return (
            <Link key={s.id} href={`/medicos/pesquisa/estudos/${s.id}`} className="panel flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-[var(--text)]">{s.title || "Sem título"}</p>
                <p className="truncate text-xs text-[var(--text-muted)]">
                  {STUDY_TYPE_LABEL[s.type] || s.type} · {STUDY_STATUS_LABEL[s.status] || s.status}
                  {updated ? ` · atualizado ${new Date(updated).toLocaleDateString("pt-BR")}` : ""}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[var(--gold-soft)] px-2.5 py-1 text-xs font-bold text-[var(--gold)]">{next.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function CatalogAndAsk() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<{ id: string; letter: string; title: string; question: string; window: string; eligible: number; total: number }[]>([]);
  const [ask, setAsk] = useState<{ n: number; total: number; withData: number; summary: string[]; catalogId: string | null; caveat: string } | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/pesquisa/plataforma")
      .then((r) => r.json())
      .then((d) => setCards(d.studies || []))
      .catch(() => {});
  }, []);

  async function runAsk() {
    setErr("");
    setBusy(true);
    try {
      const res = await fetch("/api/pesquisa/plataforma/pergunta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Não foi possível interpretar a pergunta.");
      setAsk({
        n: d.n,
        total: d.total,
        withData: d.withData,
        summary: d.parsed?.summary || [],
        catalogId: d.parsed?.catalogId || null,
        caveat: d.caveat || "",
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  async function saveAsk() {
    if (!q.trim()) return;
    setBusy(true);
    try {
      const parsedRes = await fetch("/api/pesquisa/plataforma/pergunta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const d = await parsedRes.json();
      const draft = d.draft || {};
      const res = await fetch("/api/pesquisa/studies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: draft.type || "projeto_livre",
          title: draft.title || q.slice(0, 80),
          question: q,
          filters: draft.filters || [],
          variables: draft.variables || [],
          sources: draft.sources || [],
        }),
      });
      const created = await res.json();
      if (!res.ok) throw new Error(created.error || "Não foi possível salvar.");
      router.push(`/medicos/pesquisa/estudos/${created.study.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro");
      setBusy(false);
    }
  }

  const WINDOW_LABEL: Record<string, string> = {
    primeira: "1ª consulta",
    acompanhamento: "Acompanhamento",
    ambas: "Chegada e acompanhamento",
  };

  return (
    <div className="mb-8 space-y-4">
      <Link href="/medicos/pesquisa/primeira-consulta" className="panel block border-[var(--border-gold)] transition hover:shadow-[var(--shadow-gold)]">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Estudo A (já existente)</p>
        <p className="font-display text-lg font-bold text-[var(--text)]">Primeira Consulta</p>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Coorte congelada na chegada: exames que trouxe, investigação incompleta e doença avançada. Pedidos posteriores não entram como dado da 1ª consulta.
        </p>
      </Link>

      <div className="panel space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Pergunta em linguagem natural</p>
        <p className="text-sm text-[var(--text-muted)]">
          O sistema transforma a pergunta em filtros verificáveis e mostra quantos pacientes têm dados. Não calcula prevalência municipal.
        </p>
        <textarea
          className="input-field min-h-[72px]"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ex.: Qual a frequência de bicarbonato reduzido nos pacientes com DRC G3 a G5?"
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-gold" onClick={runAsk} disabled={busy || !q.trim()}>{busy ? "Analisando…" : "Ver quantos pacientes"}</button>
          <button type="button" className="btn-ghost" onClick={saveAsk} disabled={busy || !q.trim()}>Salvar como estudo</button>
        </div>
        {err && <p className="text-sm text-[var(--danger)]">{err}</p>}
        {ask && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-soft)] px-3 py-2 text-sm">
            <p className="font-semibold text-[var(--text)]">{ask.n} paciente(s) batem os filtros · {ask.withData} com a variável medida · {ask.total} avaliados</p>
            <ul className="mt-1 list-disc pl-5 text-xs text-[var(--text-muted)]">
              {ask.summary.map((s) => <li key={s}>{s}</li>)}
            </ul>
            <p className="mt-2 text-xs text-amber-900">{ask.caveat}</p>
            {ask.catalogId && (
              <Link href={`/medicos/pesquisa/plataforma/${ask.catalogId}`} className="mt-2 inline-block text-sm font-semibold text-[var(--gold)]">
                Abrir painel do estudo de catálogo →
              </Link>
            )}
          </div>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Catálogo do interior</p>
            <h2 className="font-display text-xl font-extrabold text-[var(--text)]">Estudos independentes A–F</h2>
          </div>
          <Link href="/medicos/pesquisa/auditoria" className="text-sm font-semibold text-[var(--gold)]">Auditoria do banco →</Link>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {(cards.length ? cards : [
            { id: "chegada", letter: "A", title: "Como o paciente chega ao nefrologista no interior", question: "", window: "primeira", eligible: 0, total: 0 },
            { id: "drc", letter: "B", title: "DRC nos pacientes atendidos em Irecê e região", question: "", window: "acompanhamento", eligible: 0, total: 0 },
            { id: "potassio", letter: "C", title: "Avaliação do potássio no interior", question: "", window: "ambas", eligible: 0, total: 0 },
            { id: "bicarbonato", letter: "D", title: "Bicarbonato e distúrbios ácido-base", question: "", window: "ambas", eligible: 0, total: 0 },
            { id: "pth", letter: "E", title: "PTH e metabolismo mineral-ósseo", question: "", window: "acompanhamento", eligible: 0, total: 0 },
            { id: "sorologias", letter: "F", title: "Sorologias no interior", question: "", window: "ambas", eligible: 0, total: 0 },
          ]).map((s) => (
            <Link key={s.id} href={`/medicos/pesquisa/plataforma/${s.id}`} className="panel block transition hover:border-[var(--border-gold)]">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">Estudo {s.letter} · {WINDOW_LABEL[s.window] || s.window}</p>
              <p className="font-display text-lg font-bold text-[var(--text)]">{s.title}</p>
              {s.question ? <p className="mt-1 text-sm text-[var(--text-muted)]">{s.question}</p> : null}
              <p className="mt-2 text-xs text-[var(--text-muted)]">{s.eligible ? `${s.eligible}/${s.total} elegíveis nesta amostra` : "Abrir painel"}</p>
            </Link>
          ))}
        </div>
      </div>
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
