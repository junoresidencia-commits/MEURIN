import { NextResponse } from "next/server";
import { v4 as uuid } from "uuid";
import { getDoctorSessionId } from "@/lib/auth";
import { getDoctorById } from "@/lib/store";
import { addDocument, listDocumentsByDoctor } from "@/lib/patient-store";
import { getLetterhead, getDefaultLetterhead, type LetterheadArea } from "@/lib/letterheads-store";
import { LETTERHEADS_BUCKET, DOCPDF_BUCKET, readFile, saveFile } from "@/lib/doc-storage";
import { buildDocumentPdfDetailed, fillFields, type DocBackground } from "@/lib/document-engine";
import { jsonUtf8 } from "@/lib/json-utf8";
import { todayBr } from "@/lib/pdf-winansi";
import { applyPrescriptionMeds, resolveAvulsoPatient } from "@/lib/prescription-apply";
import { extractPrescriptionLines, isAvulsoPatientKey, prescriptionSummary } from "@/lib/prescription-meds";
import { writeAudit } from "@/lib/patient-shares-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function defaultAreaNoLetterhead(): LetterheadArea {
  return { marginTop: 0.08, marginBottom: 0.1, marginLeft: 0.1, marginRight: 0.1, repeat: "all", showPatientHeader: true, showSignature: true };
}

function tituloPadrao(type: string): string {
  const map: Record<string, string> = {
    receita: "Receita", exame: "Pedido de exames", relatorio: "Relatório médico",
    atestado: "Atestado", declaracao: "Declaração", encaminhamento: "Encaminhamento",
    parecer: "Parecer", orientacao: "Orientações", laudo: "Laudo", livre: "Documento",
  };
  return map[type] || "Documento";
}

function listItem(d: {
  id: string;
  type: string;
  title: string;
  body: string;
  patientEmail: string;
  createdAt: string;
  pdfPath?: string | null;
  status?: string | null;
}) {
  const linked = !isAvulsoPatientKey(d.patientEmail);
  return {
    id: d.id,
    type: d.type,
    title: d.title,
    body: d.body,
    patientKey: d.patientEmail,
    createdAt: d.createdAt,
    pdfUrl: d.pdfPath ? `/api/documents/${d.id}/pdf` : null,
    status: d.status || "final",
    linked,
    meds: d.type === "receita" ? extractPrescriptionLines(d.body) : [],
    summary: prescriptionSummary(d.body),
  };
}

/** Histórico dos documentos deste médico — inclusive avulsos que antes sumiam. */
export async function GET() {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return jsonUtf8({ error: "Não autenticado." }, 401);
  const docs = await listDocumentsByDoctor(doctorId, { limit: 60 });
  return jsonUtf8({ documents: docs.map(listItem) });
}

/**
 * Documento avulso gerado sobre o PAPEL TIMBRADO salvo do médico.
 * Grava no histórico; se o nome bater com um cadastro único, vai para o prontuário.
 */
export async function POST(req: Request) {
  const doctorId = await getDoctorSessionId();
  if (!doctorId) return jsonUtf8({ error: "Não autenticado." }, 401);

  try {
    const body = await req.json().catch(() => ({}));
    const type = String(body.type || "livre");
    const title = String(body.title || "").trim() || tituloPadrao(type);
    const content = String(body.content || "");
    const patientName = String(body.patientName || "").trim();
    const letterheadRaw = body.letterheadId;

    const doctor = await getDoctorById(doctorId);
    if (!doctor) return jsonUtf8({ error: "Médico não encontrado." }, 404);

    let background: DocBackground | null = null;
    let area: LetterheadArea = defaultAreaNoLetterhead();
    let usedLetterheadId: string | null = null;
    try {
      const wantId = letterheadRaw ? String(letterheadRaw) : "";
      const lh = wantId
        ? await getLetterhead(wantId)
        : letterheadRaw === undefined
          ? await getDefaultLetterhead(doctorId)
          : null;
      if (lh && lh.doctorId === doctorId) {
        const file = await readFile(LETTERHEADS_BUCKET, lh.storage, lh.filePath);
        if (file) {
          background = { kind: lh.kind, bytes: file.buffer, mime: lh.mime || file.mime };
          area = lh.area;
          usedLetterheadId = lh.id;
        }
      }
    } catch (err) {
      console.warn("[documents/avulso] letterhead_load_fallback", err instanceof Error ? err.message : err);
    }
    if (!patientName) area = { ...area, showPatientHeader: false };

    const vars: Record<string, string> = {
      paciente_nome: patientName,
      data_atual: todayBr(),
      medico_nome: doctor.name,
      medico_crm: [doctor.crm, doctor.crmState].filter(Boolean).join("-"),
      medico_rqe: doctor.rqe || "",
      medico_especialidade: doctor.specialty || "",
    };
    const filledTitle = fillFields(patientName ? `${title} — ${patientName}` : title, vars);
    const filledContent = fillFields(content, vars);

    const built = await buildDocumentPdfDetailed({
      title: filledTitle,
      content: filledContent,
      patient: patientName ? { name: patientName } : undefined,
      doctor: { name: doctor.name, crm: doctor.crm, crmState: doctor.crmState, rqe: doctor.rqe, specialty: doctor.specialty },
      area,
      background,
    });
    const pdfBytes = built.bytes;

    const resolved = await resolveAvulsoPatient(doctorId, patientName);
    let documentId = "";
    let persistWarning = false;
    try {
      const saved = await saveFile(DOCPDF_BUCKET, doctorId, {
        name: `${type}.pdf`,
        type: "application/pdf",
        buffer: Buffer.from(pdfBytes),
      });
      const now = new Date().toISOString();
      const doc = await addDocument({
        patientEmail: resolved.key,
        doctorId,
        doctorName: doctor.name,
        doctorCrm: doctor.crm,
        type,
        title: filledTitle,
        body: content,
        sharedWithPatient: false,
        letterheadId: usedLetterheadId,
        pdfPath: saved.path,
        pdfStorage: saved.storage,
        status: "final",
        version: 1,
        groupId: uuid(),
        history: [{
          at: now,
          by: doctor.name,
          action: "criado",
          detail: resolved.linked
            ? `Documento avulso vinculado ao prontuário (${type}).`
            : `Documento avulso (${type})${patientName ? ` — ${patientName}` : ""}.`,
        }],
      });
      documentId = doc.id;
      if (type === "receita" && resolved.linked) {
        await applyPrescriptionMeds({
          patientKey: resolved.key,
          doctorId,
          doctorName: doctor.name,
          body: filledContent,
        }).catch((err) => {
          console.warn("[documents/avulso] meds", err instanceof Error ? err.message : err);
        });
      }
      if (resolved.linked) {
        writeAudit({
          doctorId,
          doctorName: doctor.name,
          patientKey: resolved.key,
          action: "documento_criado",
          detail: `${type}: ${filledTitle}`,
        }).catch(() => {});
      }
    } catch (err) {
      persistWarning = true;
      console.error("[documents/avulso] persist", err instanceof Error ? err.message : err);
    }

    const meds = type === "receita" ? extractPrescriptionLines(filledContent) : [];
    return new NextResponse(new Uint8Array(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${type}-meu-rim.pdf"`,
        "Access-Control-Expose-Headers": "X-MeuRim-Document-Id, X-MeuRim-Patient-Key, X-MeuRim-Linked, X-MeuRim-Meds, X-MeuRim-Warning",
        ...(documentId ? { "X-MeuRim-Document-Id": documentId } : {}),
        "X-MeuRim-Patient-Key": resolved.key,
        "X-MeuRim-Linked": resolved.linked ? "1" : "0",
        ...(meds.length ? { "X-MeuRim-Meds": encodeURIComponent(meds.join(" · ")) } : {}),
        ...(persistWarning ? { "X-MeuRim-Warning": "persist-failed" } : {}),
      },
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "Error";
    console.error("[documents/avulso]", { status: 500, error: name });
    return jsonUtf8({
      error: "Não foi possível gerar o documento. Tente de novo.",
    }, 500);
  }
}
