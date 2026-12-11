import { NextResponse } from "next/server";
import { getDoctorSessionId } from "@/lib/auth";
import { auditFromSnapshot, buildPlatformSnapshot } from "@/lib/research-platform";

export async function GET() {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const rows = await buildPlatformSnapshot(doctorId);
  return NextResponse.json(auditFromSnapshot(rows));
}
