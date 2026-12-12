import { promises as fs } from "fs";
import path from "path";
import { v4 as uuid } from "uuid";
import { getSupabaseAdmin } from "./supabase-admin";

export type VitalKind = "bp" | "glucose" | "weight" | "symptom";

export interface HomeRecord {
  id: string;
  patientEmail: string;
  kind: VitalKind;
  systolic?: number | null;
  diastolic?: number | null;
  heartRate?: number | null;
  glucoseMgDl?: number | null;
  glucoseContext?: string | null;
  weightKg?: number | null;
  arm?: string | null;
  bodyPosition?: string | null;
  medContext?: string | null;
  symptoms?: string | null;
  note?: string | null;
  measuredAt: string;
  createdAt: string;
}

export interface FoodLog {
  id: string;
  patientEmail: string;
  food: string;
  meal?: string | null;
  quantity?: string | null;
  note?: string | null;
  loggedAt: string;
  createdAt: string;
}

export interface ClinicalNote {
  id: string;
  patientEmail: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty?: string | null;
  chiefComplaint?: string | null;
  history?: string | null;
  assessment?: string | null;
  plan?: string | null;
  sharedWithPatient: boolean;
  createdAt: string;
}

export type DocumentType = "receita" | "exame" | "relatorio" | "ter" | "consentimento" | "livre";

export interface DocHistoryEntry {
  at: string;
  by: string; // médico id/nome
  action: string; // criado | editado | assinado | disponibilizado | removido_paciente | nova_versao
  detail?: string;
}

export interface ClinicalDocument {
  id: string;
  patientEmail: string;
  doctorId: string;
  doctorName: string;
  doctorCrm?: string | null;
  type: string; // universal: receita, exame, relatorio, livre, atestado, encaminhamento, laudo, ...
  title: string;
  body: string;
  sharedWithPatient: boolean;
  createdAt: string;
  // Motor universal de documentos (opcionais — só quando gerado pelo motor):
  letterheadId?: string | null;
  pdfPath?: string | null;
  pdfStorage?: "supabase" | "local" | null;
  status?: "draft" | "final" | "signed";
  version?: number;
  groupId?: string | null;
  signedAt?: string | null;
  signedBy?: string | null;
  signatureMethod?: "eletronica" | "imagem" | "certificada" | null;
  signatureHash?: string | null;
  availableAt?: string | null;
  patientViewedAt?: string | null;
  history?: DocHistoryEntry[];
  /** LME de origem (receita/relatório/TER gerados a partir dela). */
  sourceLmeId?: string | null;
}

export interface PatientData {
  records: HomeRecord[];
  food: FoodLog[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "patient-records.json");

/** Tabelas do Supabase ainda não criadas — ficam no fallback local até a migration rodar. */
const missingTables = new Set<string>();

function isMissingTableError(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST204") return true;
  return Boolean(e.message && /does not exist|could not find the table|schema cache/i.test(e.message));
}

function supabaseActive(table: string) {
  return Boolean(getSupabaseAdmin()) && !missingTables.has(table);
}

/* --------------------------- JSON fallback --------------------------- */

type FileShape = {
  records: HomeRecord[];
  food: FoodLog[];
  notes: ClinicalNote[];
  documents: ClinicalDocument[];
  labs: LabResult[];
};

async function readFile(): Promise<FileShape> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<FileShape>;
    return {
      records: parsed.records ?? [],
      food: parsed.food ?? [],
      notes: parsed.notes ?? [],
      documents: parsed.documents ?? [],
      labs: parsed.labs ?? [],
    };
  } catch {
    return { records: [], food: [], notes: [], documents: [], labs: [] };
  }
}

async function writeFile(data: FileShape): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(data, null, 2), "utf8");
}

/* --------------------------- Row mappers --------------------------- */

function mapRecordRow(row: Record<string, unknown>): HomeRecord {
  return {
    id: String(row.id),
    patientEmail: String(row.patient_email),
    kind: String(row.kind) as VitalKind,
    systolic: row.systolic as number | null,
    diastolic: row.diastolic as number | null,
    heartRate: row.heart_rate as number | null,
    glucoseMgDl: row.glucose_mg_dl as number | null,
    glucoseContext: (row.glucose_context as string | null) ?? null,
    weightKg: row.weight_kg == null ? null : Number(row.weight_kg),
    arm: (row.arm as string | null) ?? null,
    bodyPosition: (row.body_position as string | null) ?? null,
    medContext: (row.med_context as string | null) ?? null,
    symptoms: (row.symptoms as string | null) ?? null,
    note: (row.note as string | null) ?? null,
    measuredAt: new Date(String(row.measured_at)).toISOString(),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

function mapFoodRow(row: Record<string, unknown>): FoodLog {
  return {
    id: String(row.id),
    patientEmail: String(row.patient_email),
    food: String(row.food),
    meal: (row.meal as string | null) ?? null,
    quantity: (row.quantity as string | null) ?? null,
    note: (row.note as string | null) ?? null,
    loggedAt: new Date(String(row.logged_at)).toISOString(),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

/* --------------------------- Public API --------------------------- */

export type NewHomeRecord = Omit<HomeRecord, "id" | "createdAt" | "measuredAt"> & {
  measuredAt?: string;
};

export async function addHomeRecord(input: NewHomeRecord): Promise<HomeRecord> {
  const now = new Date().toISOString();
  const record: HomeRecord = {
    id: uuid(),
    createdAt: now,
    measuredAt: input.measuredAt || now,
    ...input,
  };

  if (supabaseActive("home_records")) {
    const supabase = getSupabaseAdmin()!;
    const { error } = await supabase.from("home_records").insert({
      id: record.id,
      patient_email: record.patientEmail,
      kind: record.kind,
      systolic: record.systolic ?? null,
      diastolic: record.diastolic ?? null,
      heart_rate: record.heartRate ?? null,
      glucose_mg_dl: record.glucoseMgDl ?? null,
      glucose_context: record.glucoseContext ?? null,
      weight_kg: record.weightKg ?? null,
      arm: record.arm ?? null,
      body_position: record.bodyPosition ?? null,
      med_context: record.medContext ?? null,
      symptoms: record.symptoms ?? null,
      note: record.note ?? null,
      measured_at: record.measuredAt,
      created_at: record.createdAt,
    });
    if (error) {
      if (isMissingTableError(error)) {
        missingTables.add("home_records");
      } else {
        throw error;
      }
    } else {
      return record;
    }
  }

  const data = await readFile();
  data.records.push(record);
  await writeFile(data);
  return record;
}

export async function addFoodLog(
  input: Omit<FoodLog, "id" | "createdAt" | "loggedAt"> & { loggedAt?: string }
): Promise<FoodLog> {
  const now = new Date().toISOString();
  const log: FoodLog = {
    id: uuid(),
    createdAt: now,
    loggedAt: input.loggedAt || now,
    ...input,
  };

  if (supabaseActive("home_food_logs")) {
    const supabase = getSupabaseAdmin()!;
    const { error } = await supabase.from("home_food_logs").insert({
      id: log.id,
      patient_email: log.patientEmail,
      food: log.food,
      meal: log.meal ?? null,
      quantity: log.quantity ?? null,
      note: log.note ?? null,
      logged_at: log.loggedAt,
      created_at: log.createdAt,
    });
    if (error) {
      if (isMissingTableError(error)) {
        missingTables.add("home_food_logs");
      } else {
        throw error;
      }
    } else {
      return log;
    }
  }

  const data = await readFile();
  data.food.push(log);
  await writeFile(data);
  return log;
}

export async function getPatientData(email: string, limit = 60): Promise<PatientData> {
  const normalized = email.toLowerCase().trim();

  if (supabaseActive("home_records") && supabaseActive("home_food_logs")) {
    const supabase = getSupabaseAdmin()!;
    const [recordsRes, foodRes] = await Promise.all([
      supabase
        .from("home_records")
        .select("*")
        .eq("patient_email", normalized)
        .order("measured_at", { ascending: false })
        .limit(limit),
      supabase
        .from("home_food_logs")
        .select("*")
        .eq("patient_email", normalized)
        .order("logged_at", { ascending: false })
        .limit(limit),
    ]);

    if (recordsRes.error && isMissingTableError(recordsRes.error)) {
      missingTables.add("home_records");
    } else if (recordsRes.error) {
      throw recordsRes.error;
    } else if (foodRes.error && isMissingTableError(foodRes.error)) {
      missingTables.add("home_food_logs");
    } else if (foodRes.error) {
      throw foodRes.error;
    } else {
      return {
        records: (recordsRes.data ?? []).map((r) => mapRecordRow(r as Record<string, unknown>)),
        food: (foodRes.data ?? []).map((r) => mapFoodRow(r as Record<string, unknown>)),
      };
    }
  }

  const data = await readFile();
  const records = data.records
    .filter((r) => r.patientEmail === normalized)
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))
    .slice(0, limit);
  const food = data.food
    .filter((r) => r.patientEmail === normalized)
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
    .slice(0, limit);
  return { records, food };
}

export function latestOfKind(records: HomeRecord[], kind: VitalKind): HomeRecord | null {
  return records.find((r) => r.kind === kind) ?? null;
}

/* --------------------------- Clinical notes (evolução) --------------------------- */

function mapNoteRow(row: Record<string, unknown>): ClinicalNote {
  return {
    id: String(row.id),
    patientEmail: String(row.patient_email),
    doctorId: String(row.doctor_id),
    doctorName: String(row.doctor_name),
    doctorSpecialty: (row.doctor_specialty as string | null) ?? (row.doctorSpecialty as string | null) ?? null,
    chiefComplaint: (row.chief_complaint as string | null) ?? null,
    history: (row.history as string | null) ?? null,
    assessment: (row.assessment as string | null) ?? null,
    plan: (row.plan as string | null) ?? null,
    sharedWithPatient: Boolean(row.shared_with_patient),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export async function addClinicalNote(
  input: Omit<ClinicalNote, "id" | "createdAt">
): Promise<ClinicalNote> {
  const note: ClinicalNote = {
    id: uuid(),
    createdAt: new Date().toISOString(),
    ...input,
    patientEmail: input.patientEmail.toLowerCase().trim(),
  };

  if (supabaseActive("clinical_notes")) {
    const supabase = getSupabaseAdmin()!;
    const payload: Record<string, unknown> = {
      id: note.id,
      patient_email: note.patientEmail,
      doctor_id: note.doctorId,
      doctor_name: note.doctorName,
      kind: "evolucao",
      chief_complaint: note.chiefComplaint ?? null,
      history: note.history ?? null,
      assessment: note.assessment ?? null,
      plan: note.plan ?? null,
      shared_with_patient: note.sharedWithPatient,
      created_at: note.createdAt,
    };
    if (note.doctorSpecialty) payload.doctor_specialty = note.doctorSpecialty;
    let { error } = await supabase.from("clinical_notes").insert(payload);
    if (error && (error.code === "PGRST204" || /doctor_specialty|column|schema cache/i.test(error.message || ""))) {
      delete payload.doctor_specialty;
      ({ error } = await supabase.from("clinical_notes").insert(payload));
    }
    if (error) {
      if (isMissingTableError(error)) missingTables.add("clinical_notes");
      else throw error;
    } else {
      return note;
    }
  }

  const data = await readFile();
  data.notes.push(note);
  await writeFile(data);
  return note;
}

export async function updateClinicalNote(
  id: string,
  patch: Partial<Pick<ClinicalNote, "chiefComplaint" | "history" | "assessment" | "plan" | "sharedWithPatient">>
): Promise<ClinicalNote | null> {
  const payload: Record<string, unknown> = {};
  if (patch.chiefComplaint !== undefined) payload.chief_complaint = patch.chiefComplaint;
  if (patch.history !== undefined) payload.history = patch.history;
  if (patch.assessment !== undefined) payload.assessment = patch.assessment;
  if (patch.plan !== undefined) payload.plan = patch.plan;
  if (patch.sharedWithPatient !== undefined) payload.shared_with_patient = patch.sharedWithPatient;

  if (supabaseActive("clinical_notes")) {
    const supabase = getSupabaseAdmin()!;
    const { data, error } = await supabase
      .from("clinical_notes")
      .update(payload)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) {
      if (isMissingTableError(error)) missingTables.add("clinical_notes");
      else throw error;
    } else if (data) {
      return mapNoteRow(data as Record<string, unknown>);
    }
  }

  const file = await readFile();
  const idx = file.notes.findIndex((n) => n.id === id);
  if (idx < 0) return null;
  file.notes[idx] = { ...file.notes[idx], ...patch };
  await writeFile(file);
  return file.notes[idx];
}

export async function getClinicalNotes(
  email: string,
  { onlyShared = false }: { onlyShared?: boolean } = {}
): Promise<ClinicalNote[]> {
  const normalized = email.toLowerCase().trim();

  if (supabaseActive("clinical_notes")) {
    const supabase = getSupabaseAdmin()!;
    let query = supabase
      .from("clinical_notes")
      .select("*")
      .eq("patient_email", normalized)
      .order("created_at", { ascending: false });
    if (onlyShared) query = query.eq("shared_with_patient", true);
    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) missingTables.add("clinical_notes");
      else throw error;
    } else {
      return (data ?? []).map((r) => mapNoteRow(r as Record<string, unknown>));
    }
  }

  const file = await readFile();
  return file.notes
    .filter((n) => n.patientEmail === normalized && (!onlyShared || n.sharedWithPatient))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Evoluções de vários pacientes em consultas agrupadas (evita N+1 na pesquisa). */
export async function getNotesByEmails(emails: string[]): Promise<Map<string, ClinicalNote[]>> {
  const keys = Array.from(new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean)));
  const out = new Map<string, ClinicalNote[]>();
  const ingest = (notes: ClinicalNote[]) => {
    for (const n of notes) {
      const arr = out.get(n.patientEmail) || [];
      arr.push(n);
      out.set(n.patientEmail, arr);
    }
  };
  if (keys.length === 0) return out;
  if (supabaseActive("clinical_notes")) {
    const supabase = getSupabaseAdmin()!;
    const CHUNK = 80;
    let missing = false;
    for (let i = 0; i < keys.length; i += CHUNK) {
      const chunk = keys.slice(i, i + CHUNK);
      const { data, error } = await supabase.from("clinical_notes").select("*").in("patient_email", chunk);
      if (error) {
        if (isMissingTableError(error)) {
          missingTables.add("clinical_notes");
          missing = true;
          break;
        }
        throw error;
      }
      ingest((data ?? []).map((r) => mapNoteRow(r as Record<string, unknown>)));
    }
    if (!missing) {
      for (const arr of out.values()) arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return out;
    }
  }
  const file = await readFile();
  const set = new Set(keys);
  ingest(file.notes.filter((n) => set.has(n.patientEmail)));
  for (const arr of out.values()) arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out;
}

/* --------------------------- Documentos (receita / exame / relatório) --------------------------- */

function mapDocumentRow(row: Record<string, unknown>): ClinicalDocument {
  return {
    id: String(row.id),
    patientEmail: String(row.patient_email),
    doctorId: String(row.doctor_id),
    doctorName: String(row.doctor_name),
    doctorCrm: (row.doctor_crm as string | null) ?? null,
    type: String(row.type),
    title: String(row.title),
    body: String(row.body ?? ""),
    sharedWithPatient: Boolean(row.shared_with_patient),
    createdAt: new Date(String(row.created_at)).toISOString(),
    letterheadId: (row.letterhead_id as string) ?? null,
    pdfPath: (row.pdf_path as string) ?? null,
    pdfStorage: (row.pdf_storage as "supabase" | "local") ?? null,
    status: (row.status as ClinicalDocument["status"]) ?? "final",
    version: typeof row.version === "number" ? (row.version as number) : Number(row.version ?? 1),
    groupId: (row.group_id as string) ?? null,
    signedAt: (row.signed_at as string) ?? null,
    signedBy: (row.signed_by as string) ?? null,
    signatureMethod: (row.signature_method as ClinicalDocument["signatureMethod"]) ?? null,
    signatureHash: (row.signature_hash as string) ?? null,
    availableAt: (row.available_at as string) ?? null,
    patientViewedAt: (row.patient_viewed_at as string) ?? null,
    history: Array.isArray(row.history) ? (row.history as DocHistoryEntry[]) : [],
    sourceLmeId: (row.source_lme_id as string) ?? (row.sourceLmeId as string) ?? null,
  };
}

export async function addDocument(
  input: Omit<ClinicalDocument, "id" | "createdAt">
): Promise<ClinicalDocument> {
  const doc: ClinicalDocument = {
    id: uuid(),
    createdAt: new Date().toISOString(),
    ...input,
    patientEmail: input.patientEmail.toLowerCase().trim(),
  };

  if (supabaseActive("documents")) {
    const supabase = getSupabaseAdmin()!;
    const { error } = await supabase.from("documents").insert({
      id: doc.id,
      patient_email: doc.patientEmail,
      doctor_id: doc.doctorId,
      doctor_name: doc.doctorName,
      doctor_crm: doc.doctorCrm ?? null,
      type: doc.type,
      title: doc.title,
      body: doc.body,
      shared_with_patient: doc.sharedWithPatient,
      created_at: doc.createdAt,
      letterhead_id: doc.letterheadId ?? null,
      pdf_path: doc.pdfPath ?? null,
      pdf_storage: doc.pdfStorage ?? null,
      status: doc.status ?? "final",
      version: doc.version ?? 1,
      group_id: doc.groupId ?? null,
      signed_at: doc.signedAt ?? null,
      signed_by: doc.signedBy ?? null,
      signature_method: doc.signatureMethod ?? null,
      signature_hash: doc.signatureHash ?? null,
      available_at: doc.availableAt ?? null,
      history: doc.history ?? [],
      source_lme_id: doc.sourceLmeId ?? null,
    });
    if (error) {
      if (isMissingTableError(error) && /source_lme_id|column/i.test((error as { message?: string }).message || "")) {
        const { error: retry } = await supabase.from("documents").insert({
          id: doc.id,
          patient_email: doc.patientEmail,
          doctor_id: doc.doctorId,
          doctor_name: doc.doctorName,
          doctor_crm: doc.doctorCrm ?? null,
          type: doc.type,
          title: doc.title,
          body: doc.body,
          shared_with_patient: doc.sharedWithPatient,
          created_at: doc.createdAt,
          letterhead_id: doc.letterheadId ?? null,
          pdf_path: doc.pdfPath ?? null,
          pdf_storage: doc.pdfStorage ?? null,
          status: doc.status ?? "final",
          version: doc.version ?? 1,
          group_id: doc.groupId ?? null,
          signed_at: doc.signedAt ?? null,
          signed_by: doc.signedBy ?? null,
          signature_method: doc.signatureMethod ?? null,
          signature_hash: doc.signatureHash ?? null,
          available_at: doc.availableAt ?? null,
          history: doc.history ?? [],
        });
        if (!retry) return doc;
        if (isMissingTableError(retry)) missingTables.add("documents");
        else throw retry;
      } else if (isMissingTableError(error)) missingTables.add("documents");
      else throw error;
    } else {
      return doc;
    }
  }

  const data = await readFile();
  data.documents.push(doc);
  await writeFile(data);
  return doc;
}

export async function getDocuments(
  email: string,
  { onlyShared = false }: { onlyShared?: boolean } = {}
): Promise<ClinicalDocument[]> {
  const normalized = email.toLowerCase().trim();

  if (supabaseActive("documents")) {
    const supabase = getSupabaseAdmin()!;
    let query = supabase
      .from("documents")
      .select("*")
      .eq("patient_email", normalized)
      .order("created_at", { ascending: false });
    if (onlyShared) query = query.eq("shared_with_patient", true);
    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) missingTables.add("documents");
      else throw error;
    } else {
      return (data ?? []).map((r) => mapDocumentRow(r as Record<string, unknown>));
    }
  }

  const file = await readFile();
  return file.documents
    .filter((d) => d.patientEmail === normalized && (!onlyShared || d.sharedWithPatient))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Documentos de vários pacientes em consultas agrupadas (evita N+1 na pesquisa). */
export async function getDocumentsByEmails(emails: string[]): Promise<Map<string, ClinicalDocument[]>> {
  const keys = Array.from(new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean)));
  const out = new Map<string, ClinicalDocument[]>();
  const ingest = (docs: ClinicalDocument[]) => {
    for (const d of docs) {
      const arr = out.get(d.patientEmail) || [];
      arr.push(d);
      out.set(d.patientEmail, arr);
    }
  };
  if (keys.length === 0) return out;
  if (supabaseActive("documents")) {
    const supabase = getSupabaseAdmin()!;
    const CHUNK = 80;
    let missing = false;
    for (let i = 0; i < keys.length; i += CHUNK) {
      const chunk = keys.slice(i, i + CHUNK);
      const { data, error } = await supabase
        .from("documents")
        .select("id,patient_email,doctor_id,doctor_name,type,title,body,shared_with_patient,created_at")
        .in("patient_email", chunk);
      if (error) {
        if (isMissingTableError(error)) {
          missingTables.add("documents");
          missing = true;
          break;
        }
        throw error;
      }
      ingest((data ?? []).map((r) => mapDocumentRow(r as Record<string, unknown>)));
    }
    if (!missing) {
      for (const arr of out.values()) arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return out;
    }
  }
  const file = await readFile();
  const set = new Set(keys);
  ingest(file.documents.filter((d) => set.has(d.patientEmail)));
  for (const arr of out.values()) arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out;
}

/* --------------------------- Exames laboratoriais --------------------------- */

export interface LabResult {
  id: string;
  patientEmail: string;
  doctorId?: string | null;
  testKey: string;
  value: number;
  unit?: string | null;
  referenceRange?: string | null;
  origin?: string | null;
  /** Metadados (ex.: TFGe calculada: equação, versão, creatinina de origem). */
  meta?: Record<string, unknown> | null;
  measuredAt: string;
  createdAt: string;
}

function mapLabRow(r: Record<string, unknown>): LabResult {
  return {
    id: String(r.id),
    patientEmail: String(r.patient_email),
    doctorId: (r.doctor_id as string | null) ?? null,
    testKey: String(r.test_key),
    value: Number(r.value),
    unit: (r.unit as string | null) ?? null,
    referenceRange: (r.reference_range as string | null) ?? null,
    origin: (r.origin as string | null) ?? null,
    meta: (r.meta as Record<string, unknown> | null) ?? null,
    measuredAt: new Date(String(r.measured_at)).toISOString(),
    createdAt: new Date(String(r.created_at)).toISOString(),
  };
}

export async function addLabResult(
  input: Omit<LabResult, "id" | "createdAt">
): Promise<LabResult> {
  const row: LabResult = {
    id: uuid(),
    createdAt: new Date().toISOString(),
    ...input,
    patientEmail: input.patientEmail.toLowerCase().trim(),
  };
  if (supabaseActive("lab_results")) {
    const supabase = getSupabaseAdmin()!;
    const { error } = await supabase.from("lab_results").insert({
      id: row.id,
      patient_email: row.patientEmail,
      doctor_id: row.doctorId ?? null,
      test_key: row.testKey,
      value: row.value,
      unit: row.unit ?? null,
      reference_range: row.referenceRange ?? null,
      origin: row.origin ?? null,
      meta: row.meta ?? null,
      measured_at: row.measuredAt,
      created_at: row.createdAt,
    });
    if (error) {
      if (isMissingTableError(error)) missingTables.add("lab_results");
      else throw error;
    } else {
      return row;
    }
  }
  const data = await readFile();
  data.labs.push(row);
  await writeFile(data);
  return row;
}

export async function getLabResults(email: string): Promise<LabResult[]> {
  const normalized = email.toLowerCase().trim();
  if (supabaseActive("lab_results")) {
    const supabase = getSupabaseAdmin()!;
    const { data, error } = await supabase
      .from("lab_results")
      .select("*")
      .eq("patient_email", normalized)
      .order("measured_at", { ascending: true });
    if (error) {
      if (isMissingTableError(error)) missingTables.add("lab_results");
      else throw error;
    } else {
      return (data ?? []).map((r) => mapLabRow(r as Record<string, unknown>));
    }
  }
  const data = await readFile();
  return data.labs
    .filter((l) => l.patientEmail === normalized)
    .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
}

/** Todos os exames de vários pacientes (série temporal) — janelas de pesquisa. */
export async function getAllLabsByEmails(emails: string[]): Promise<Map<string, LabResult[]>> {
  const keys = Array.from(new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean)));
  const out = new Map<string, LabResult[]>();
  const ingest = (rows: LabResult[]) => {
    for (const r of rows) {
      const arr = out.get(r.patientEmail) || [];
      arr.push(r);
      out.set(r.patientEmail, arr);
    }
  };
  if (keys.length === 0) return out;
  if (supabaseActive("lab_results")) {
    const supabase = getSupabaseAdmin()!;
    const CHUNK = 80;
    let missing = false;
    for (let i = 0; i < keys.length; i += CHUNK) {
      const chunk = keys.slice(i, i + CHUNK);
      const { data, error } = await supabase
        .from("lab_results")
        .select("id,patient_email,doctor_id,test_key,value,unit,reference_range,origin,meta,measured_at,created_at")
        .in("patient_email", chunk)
        .order("measured_at", { ascending: true });
      if (error) {
        if (isMissingTableError(error)) {
          missingTables.add("lab_results");
          missing = true;
          break;
        }
        throw error;
      }
      ingest((data ?? []).map((r) => mapLabRow(r as Record<string, unknown>)));
    }
    if (!missing) {
      for (const arr of out.values()) arr.sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
      return out;
    }
  }
  const data = await readFile();
  const keySet = new Set(keys);
  ingest(data.labs.filter((l) => keySet.has(l.patientEmail)));
  for (const arr of out.values()) arr.sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  return out;
}

/**
 * Últimos exames (por testKey) de vários pacientes em UMA consulta.
 * Retorna Map<patientKey, Map<testKey, {value, unit, measuredAt}>>.
 * Evita N requisições ao montar listas/painéis.
 */
export async function getLatestLabsByEmails(
  emails: string[]
): Promise<Map<string, Map<string, { value: number; unit: string | null; measuredAt: string }>>> {
  const keys = Array.from(new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean)));
  const out = new Map<string, Map<string, { value: number; unit: string | null; measuredAt: string }>>();
  if (keys.length === 0) return out;

  const ingest = (rows: LabResult[]) => {
    // rows em ordem crescente por data → o último de cada (email,testKey) é o mais recente.
    for (const r of rows) {
      const pm = out.get(r.patientEmail) || new Map();
      pm.set(r.testKey, { value: r.value, unit: r.unit || null, measuredAt: r.measuredAt });
      out.set(r.patientEmail, pm);
    }
  };

  if (supabaseActive("lab_results")) {
    const supabase = getSupabaseAdmin()!;
    const CHUNK = 80;
    let missing = false;
    for (let i = 0; i < keys.length; i += CHUNK) {
      const chunk = keys.slice(i, i + CHUNK);
      const { data, error } = await supabase
        .from("lab_results")
        .select("patient_email,test_key,value,unit,measured_at")
        .in("patient_email", chunk)
        .order("measured_at", { ascending: true });
      if (error) {
        if (isMissingTableError(error)) {
          missingTables.add("lab_results");
          missing = true;
          break;
        }
        throw error;
      }
      ingest(
        (data ?? []).map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: "",
            patientEmail: String(row.patient_email).toLowerCase().trim(),
            doctorId: null,
            testKey: String(row.test_key),
            value: Number(row.value),
            unit: (row.unit as string | null) ?? null,
            referenceRange: null,
            origin: null,
            meta: null,
            measuredAt: new Date(String(row.measured_at)).toISOString(),
            createdAt: "",
          };
        })
      );
    }
    if (!missing) return out;
  }
  const data = await readFile();
  const keySet = new Set(keys);
  ingest(
    data.labs
      .filter((l) => keySet.has(l.patientEmail))
      .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
  );
  return out;
}

/**
 * Exames importados/cadastrados recentemente (por createdAt) de vários pacientes.
 * Usado no card "Novos exames" do Painel. Retorna os mais recentes primeiro.
 */
export async function getRecentLabsByEmails(emails: string[], sinceMs: number, limit = 30): Promise<LabResult[]> {
  const keys = Array.from(new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean)));
  if (keys.length === 0) return [];
  const sinceIso = new Date(sinceMs).toISOString();
  if (supabaseActive("lab_results")) {
    const supabase = getSupabaseAdmin()!;
    const CHUNK = 80;
    const collected: LabResult[] = [];
    let missing = false;
    for (let i = 0; i < keys.length; i += CHUNK) {
      const chunk = keys.slice(i, i + CHUNK);
      const { data, error } = await supabase
        .from("lab_results")
        .select("*")
        .in("patient_email", chunk)
        .gte("created_at", sinceIso)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) {
        if (isMissingTableError(error)) {
          missingTables.add("lab_results");
          missing = true;
          break;
        }
        throw error;
      }
      collected.push(...(data ?? []).map((r) => mapLabRow(r as Record<string, unknown>)));
    }
    if (!missing) return collected.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  const data = await readFile();
  const keySet = new Set(keys);
  return data.labs
    .filter((l) => keySet.has(l.patientEmail) && l.createdAt >= sinceIso)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** Remove um resultado de exame (usado ao "atualizar" um exame já existente na mesma data). */
export async function deleteLabResult(id: string): Promise<void> {
  if (supabaseActive("lab_results")) {
    const supabase = getSupabaseAdmin()!;
    const { error } = await supabase.from("lab_results").delete().eq("id", id);
    if (error) {
      if (isMissingTableError(error)) missingTables.add("lab_results");
      else throw error;
      return;
    }
    return;
  }
  const data = await readFile();
  data.labs = data.labs.filter((l) => l.id !== id);
  await writeFile(data);
}

export async function getDocumentById(id: string): Promise<ClinicalDocument | null> {
  if (supabaseActive("documents")) {
    const supabase = getSupabaseAdmin()!;
    const { data, error } = await supabase.from("documents").select("*").eq("id", id).maybeSingle();
    if (error) {
      if (isMissingTableError(error)) missingTables.add("documents");
      else throw error;
    } else {
      return data ? mapDocumentRow(data as Record<string, unknown>) : null;
    }
  }

  const file = await readFile();
  return file.documents.find((d) => d.id === id) ?? null;
}

/** Versões de um mesmo documento (mesmo groupId). Não altera registros. */
export async function getDocumentsByGroup(groupId: string): Promise<ClinicalDocument[]> {
  const gid = groupId.trim();
  if (!gid) return [];
  if (supabaseActive("documents")) {
    const supabase = getSupabaseAdmin()!;
    const { data, error } = await supabase.from("documents").select("*").eq("group_id", gid);
    if (error) {
      if (isMissingTableError(error)) missingTables.add("documents");
      else throw error;
    } else {
      return (data ?? []).map((r) => mapDocumentRow(r as Record<string, unknown>));
    }
  }
  const file = await readFile();
  return file.documents.filter((d) => d.groupId === gid);
}

/** Exclui um documento (registro). O PDF em storage é removido pela rota. */
export async function deleteDocument(id: string): Promise<void> {
  if (supabaseActive("documents")) {
    const supabase = getSupabaseAdmin()!;
    const { error } = await supabase.from("documents").delete().eq("id", id);
    if (error) {
      if (isMissingTableError(error)) missingTables.add("documents");
      else throw error;
      return;
    }
    return;
  }
  const file = await readFile();
  file.documents = file.documents.filter((d) => d.id !== id);
  await writeFile(file);
}

/** Atualiza campos de um documento (uso interno pelas rotas do motor de documentos). */
export async function updateDocument(id: string, patch: Partial<ClinicalDocument>): Promise<ClinicalDocument | null> {
  const map: Record<string, unknown> = {};
  const m = (k: keyof ClinicalDocument, col: string) => { if (patch[k] !== undefined) map[col] = patch[k] as unknown; };
  m("title", "title"); m("body", "body"); m("type", "type");
  m("sharedWithPatient", "shared_with_patient");
  m("letterheadId", "letterhead_id"); m("pdfPath", "pdf_path"); m("pdfStorage", "pdf_storage");
  m("status", "status"); m("version", "version"); m("groupId", "group_id");
  m("signedAt", "signed_at"); m("signedBy", "signed_by"); m("signatureMethod", "signature_method"); m("signatureHash", "signature_hash");
  m("availableAt", "available_at"); m("patientViewedAt", "patient_viewed_at"); m("history", "history");
  m("sourceLmeId", "source_lme_id");

  if (supabaseActive("documents")) {
    const supabase = getSupabaseAdmin()!;
    const { data, error } = await supabase.from("documents").update(map).eq("id", id).select().maybeSingle();
    if (error) {
      if (isMissingTableError(error)) missingTables.add("documents");
      else throw error;
    } else {
      return data ? mapDocumentRow(data as Record<string, unknown>) : null;
    }
  }
  const file = await readFile();
  const idx = file.documents.findIndex((d) => d.id === id);
  if (idx < 0) return null;
  file.documents[idx] = { ...file.documents[idx], ...patch };
  await writeFile(file);
  return file.documents[idx];
}

function appendHistory(doc: ClinicalDocument, entry: DocHistoryEntry): DocHistoryEntry[] {
  return [...(doc.history ?? []), entry];
}

/** Disponibiliza (ou remove) o documento na área do paciente, registrando no histórico. */
export async function setDocumentAvailability(id: string, available: boolean, by: string): Promise<ClinicalDocument | null> {
  const doc = await getDocumentById(id);
  if (!doc) return null;
  const now = new Date().toISOString();
  return updateDocument(id, {
    sharedWithPatient: available,
    availableAt: available ? now : doc.availableAt ?? null,
    history: appendHistory(doc, { at: now, by, action: available ? "disponibilizado" : "removido_paciente" }),
  });
}

/** Marca o documento como assinado (eletrônica/imagem) — versão passa a ser imutável. */
export async function signDocument(id: string, opts: { by: string; method: NonNullable<ClinicalDocument["signatureMethod"]>; hash: string }): Promise<ClinicalDocument | null> {
  const doc = await getDocumentById(id);
  if (!doc) return null;
  const now = new Date().toISOString();
  return updateDocument(id, {
    status: "signed",
    signedAt: now,
    signedBy: opts.by,
    signatureMethod: opts.method,
    signatureHash: opts.hash,
    history: appendHistory(doc, { at: now, by: opts.by, action: "assinado", detail: `${opts.method} (${opts.hash.slice(0, 12)}…)` }),
  });
}

export async function markPatientViewed(id: string): Promise<void> {
  const doc = await getDocumentById(id);
  if (!doc || doc.patientViewedAt) return;
  await updateDocument(id, { patientViewedAt: new Date().toISOString() });
}

/** Documento complementar já ligado a uma LME (mesmo tipo). Prefere o mais recente. */
export async function findLmeLinkedDocument(
  patientEmail: string,
  lmeId: string,
  type: string,
): Promise<ClinicalDocument | null> {
  const list = await getDocuments(patientEmail);
  const hits = list.filter((d) => d.type === type && d.sourceLmeId === lmeId);
  if (hits.length) return hits[0];
  // Fallback: rascunho do wizard (mesmo tipo, sem PDF, recém-criado) — evita duplicar.
  return null;
}
