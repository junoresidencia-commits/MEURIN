"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/medicos/pesquisa/estudos", label: "Estudos", match: "estudos" as const },
  { href: "/medicos/pesquisa/primeira-consulta", label: "Primeira Consulta", match: "primeira" as const },
  { href: "/medicos/pesquisa/auditoria", label: "Auditoria", match: "auditoria" as const },
];

export function PesquisaSectionNav() {
  const path = usePathname() || "";
  const onFirst = path.startsWith("/medicos/pesquisa/primeira-consulta");
  const onAuditoria = path.startsWith("/medicos/pesquisa/auditoria") || path.startsWith("/medicos/pesquisa/plataforma");
  const onEstudos =
    !onFirst &&
    !onAuditoria &&
    (path === "/medicos/pesquisa" ||
      path.startsWith("/medicos/pesquisa/estudos") ||
      path.startsWith("/medicos/pesquisa/casos") ||
      path.startsWith("/medicos/pesquisa/coorte") ||
      path.startsWith("/medicos/pesquisa/ideias") ||
      path.startsWith("/medicos/pesquisa/dicionario"));

  return (
    <div className="mb-6 flex flex-wrap gap-1 rounded-2xl border border-[var(--border)] bg-white p-1">
      {TABS.map((t) => {
        const on = t.match === "primeira" ? onFirst : t.match === "auditoria" ? onAuditoria : onEstudos;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${on ? "bg-[var(--gold)] text-white" : "text-[var(--text-soft)] hover:bg-[var(--gold-soft)]"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
