import { NextResponse } from "next/server";
import { getDoctorSessionId } from "@/lib/auth";
import { CATALOG_BY_ID, catalogStudyId } from "@/lib/research-catalog";
import { ETHICS_STATUSES } from "@/lib/research-governance";
import { exportGate, getProtocol, listConsents, upsertProtocol } from "@/lib/research-governance-store";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { id } = await ctx.params;
  const def = CATALOG_BY_ID.get(id);
  if (!def) return NextResponse.json({ error: "Estudo de catálogo não encontrado." }, { status: 404 });
  const studyId = catalogStudyId(id);
  const protocol = await getProtocol(studyId, doctorId);
  const consents = await listConsents(studyId, doctorId);
  const gate = await exportGate(studyId, doctorId, def.type);
  return NextResponse.json({ protocol, consents, export: gate });
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { id } = await ctx.params;
  const def = CATALOG_BY_ID.get(id);
  if (!def) return NextResponse.json({ error: "Estudo de catálogo não encontrado." }, { status: 404 });
  const studyId = catalogStudyId(id);
  const body = await req.json().catch(() => ({}));
  const ethicsStatus = ETHICS_STATUSES.includes(body.ethicsStatus) ? body.ethicsStatus : "none";
  const protocol = await upsertProtocol({
    studyId,
    doctorId,
    clinicId: typeof body.clinicId === "string" ? body.clinicId : null,
    ethicsStatus,
    protocolCode: body.protocolCode ?? null,
    ethicsBody: body.ethicsBody ?? null,
    waiverReason: body.waiverReason ?? null,
    notes: body.notes ?? null,
  });
  const consents = await listConsents(studyId, doctorId);
  const gate = await exportGate(studyId, doctorId, def.type);
  return NextResponse.json({ protocol, consents, export: gate });
}
