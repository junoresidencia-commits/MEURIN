import { NextResponse } from "next/server";
import { getDoctorSessionId } from "@/lib/auth";
import { CATALOG_BY_ID, catalogStudyId } from "@/lib/research-catalog";
import { exportGate, logExport } from "@/lib/research-governance-store";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { id } = await ctx.params;
  const def = CATALOG_BY_ID.get(id);
  if (!def) return NextResponse.json({ error: "Estudo de catálogo não encontrado." }, { status: 404 });
  const studyId = catalogStudyId(id);
  const gate = await exportGate(studyId, doctorId, def.type);
  if (!gate.ok) return NextResponse.json({ error: gate.reason, export: gate }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  await logExport({
    studyId,
    doctorId,
    format: String(body.format || "csv"),
    rowCount: Number(body.rowCount || 0),
  });
  return NextResponse.json({ ok: true, export: gate });
}
