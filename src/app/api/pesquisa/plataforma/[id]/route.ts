import { NextResponse } from "next/server";
import { getDoctorSessionId } from "@/lib/auth";
import { CATALOG_BY_ID } from "@/lib/research-catalog";
import { platformStudy } from "@/lib/research-platform";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { id } = await ctx.params;
  if (!CATALOG_BY_ID.has(id)) return NextResponse.json({ error: "Estudo de catálogo não encontrado." }, { status: 404 });
  const url = new URL(req.url);
  const anonymize = url.searchParams.get("anonymize") !== "0";
  const regionOnly = url.searchParams.get("regiao") === "1";
  const panel = await platformStudy(doctorId, id, { anonymize, regionOnly });
  if (!panel) return NextResponse.json({ error: "Estudo de catálogo não encontrado." }, { status: 404 });
  return NextResponse.json(panel);
}
