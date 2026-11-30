import "server-only";
import { extractPrescriptionLines, isAvulsoPatientKey, matchDoctorPatient, mergeMedicationText } from "./prescription-meds";
import { applyProfileChanges, getProfile } from "./clinical-profile-store";
import { clinicalKey, findPatientByClinicalKey, listPatientsByDoctor, updatePatient, type Patient } from "./patients-store";

export function avulsoPatientKey(doctorId: string): string {
  return `avulso:${doctorId}`;
}

export { matchDoctorPatient };

export async function resolveAvulsoPatient(
  doctorId: string,
  patientName: string
): Promise<{ key: string; patient: Patient | null; linked: boolean }> {
  const name = String(patientName || "").trim();
  if (!name) return { key: avulsoPatientKey(doctorId), patient: null, linked: false };
  const mine = await listPatientsByDoctor(doctorId);
  const hit = matchDoctorPatient(mine, name);
  if (hit) return { key: clinicalKey(hit), patient: hit, linked: true };
  return { key: avulsoPatientKey(doctorId), patient: null, linked: false };
}

/** Grava no prontuário as medicações da receita, sem apagar as que já estavam. */
export async function applyPrescriptionMeds(opts: {
  patientKey: string;
  doctorId: string;
  doctorName?: string | null;
  body: string;
}): Promise<string[]> {
  const lines = extractPrescriptionLines(opts.body);
  if (!lines.length) return [];
  const key = opts.patientKey.toLowerCase().trim();
  if (!key || isAvulsoPatientKey(key)) return lines;

  const profile = await getProfile(key);
  const patient = await findPatientByClinicalKey(key);
  const current = String(profile?.data?.medicamentos_em_uso || patient?.medications || "");
  const merged = mergeMedicationText(current, lines);
  if (merged === current.trim()) return lines;

  await applyProfileChanges(
    key,
    opts.doctorId,
    opts.doctorName || opts.doctorId,
    { medicamentos_em_uso: merged },
    "pdf",
    { respectPriority: false }
  );
  if (patient && patient.doctorId === opts.doctorId) {
    await updatePatient(patient.id, { medications: merged || null });
  }
  return lines;
}
