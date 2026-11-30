import { NextResponse } from "next/server";
import { getDoctorSessionId } from "@/lib/auth";
import { getDoctorById } from "@/lib/store";
import { addDocument, type DocumentType } from "@/lib/patient-store";
import { resolvePatientAccess } from "@/lib/doctor-access";
import { applyPrescriptionMeds } from "@/lib/prescription-apply";

const TYPES = ["receita", "exame", "relatorio"] as const satisfies readonly DocumentType[];
const DEFAULT_TITLE: Record<(typeof TYPES)[number], string> = {
  receita: "Receita médica",
  exame: "Solicitação de exames",
  relatorio: "Relatório médico",
};

export async function POST(
  req: Request,
  { params }: { params: Promise<{ email: string }> }
) {
  const doctorId = await getDoctorSessionId();
  const { email: rawParam } = await params;
  const access = await resolvePatientAccess(rawParam);
  if (!access) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Você não tem acesso a este paciente." }, { status: 403 });
  }

  const doctor = doctorId ? await getDoctorById(doctorId) : null;
  if (!doctor) {
    return NextResponse.json({ error: "Médico não encontrado." }, { status: 403 });
  }

  const bodyReq = await req.json();
  const type = String(bodyReq.type) as (typeof TYPES)[number];
  if (!(TYPES as readonly string[]).includes(type)) {
    return NextResponse.json({ error: "Tipo de documento inválido." }, { status: 400 });
  }
  const body = String(bodyReq.body || "").trim();
  if (!body) {
    return NextResponse.json({ error: "Escreva o conteúdo do documento." }, { status: 400 });
  }

  const doc = await addDocument({
    patientEmail: access.key,
    doctorId: doctor.id,
    doctorName: doctor.name,
    doctorCrm: doctor.crm,
    type,
    title: String(bodyReq.title || "").trim() || DEFAULT_TITLE[type],
    body,
    sharedWithPatient: bodyReq.sharedWithPatient !== false,
    status: bodyReq.status === "draft" ? "draft" : "final",
    sourceLmeId: bodyReq.sourceLmeId ? String(bodyReq.sourceLmeId) : null,
  });

  let meds: string[] = [];
  if (type === "receita") {
    try {
      meds = await applyPrescriptionMeds({
        patientKey: access.key,
        doctorId: doctor.id,
        doctorName: doctor.name,
        body,
      });
    } catch (err) {
      console.warn("[patients/documents] meds", err instanceof Error ? err.message : err);
    }
  }

  return NextResponse.json({ document: doc, meds }, { status: 201 });
}
