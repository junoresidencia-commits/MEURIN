import { NextResponse } from "next/server";
import { getDoctorSessionId } from "@/lib/auth";
import { parseResearchQuestion, questionToStudyDraft } from "@/lib/research-catalog";
import { applyParsedQuestion, buildPlatformSnapshot } from "@/lib/research-platform";

export async function POST(req: Request) {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const question = String(body.question || "").trim();
  if (!question) return NextResponse.json({ error: "Escreva a pergunta." }, { status: 400 });
  const parsed = parseResearchQuestion(question);
  const rows = await buildPlatformSnapshot(doctorId);
  const applied = applyParsedQuestion(rows, parsed);
  const draft = questionToStudyDraft(parsed);
  const preview = applied.patients.slice(0, 40).map((p, i) => ({
    codigo: `P${String(i + 1).padStart(4, "0")}`,
    id: p.id,
    municipio: p.municipio,
    estagio_g: p.estagioG,
    drc_registrado: p.drcRegistrado,
    k_ultimo: p.kLatest,
    hco3_serico: p.hco3SerumLatest,
    pth_ultimo: p.pthLatest,
  }));
  return NextResponse.json({
    parsed,
    draft,
    n: applied.n,
    total: applied.total,
    withData: applied.withData,
    patients: preview,
    caveat:
      "O denominador “com dados” é quem tem a variável medida. Frequências desta amostra ambulatorial não são prevalências de Irecê ou da região.",
  });
}
