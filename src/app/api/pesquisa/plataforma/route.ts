import { NextResponse } from "next/server";
import { getDoctorSessionId } from "@/lib/auth";
import { CATALOG_STUDIES, SAMPLE_CAVEAT } from "@/lib/research-catalog";
import { platformOverview } from "@/lib/research-platform";

export async function GET() {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const data = await platformOverview(doctorId);
  return NextResponse.json({
    ...data,
    catalog: CATALOG_STUDIES,
    caveats: [SAMPLE_CAVEAT],
  });
}
