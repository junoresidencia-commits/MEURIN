import assert from "node:assert/strict";
import {
  extractPrescriptionLines,
  isAvulsoPatientKey,
  matchDoctorPatient,
  mergeMedicationText,
  prescriptionSummary,
} from "../src/lib/prescription-meds";

const posology = [
  "Losartana 50 mg",
  "1 comprimido(s) — via Oral — 1x ao dia — Uso contínuo",
  "Quantidade: 30 comprimido(s)",
  "",
  "Dapagliflozina 10 mg",
  "1 comprimido(s) — via Oral — 1x ao dia — Uso contínuo",
  "Quantidade: 30 comprimido(s)",
  "Orientações: tomar pela manhã",
].join("\n");

const lines = extractPrescriptionLines(posology);
assert.deepEqual(lines, ["Losartana 50 mg", "Dapagliflozina 10 mg"]);
assert.equal(prescriptionSummary(posology), "Losartana 50 mg · Dapagliflozina 10 mg");

const numbered = `CID-10: N18.3

1. Cinacalcete 30 mg
   Via: via oral
   Dose: 1 comprimido
   Frequência: 1x ao dia
   Duração: uso contínuo
   Quantidade: 30

2. Sevelâmer 800 mg
   Via: via oral
   Dose: 2 comprimidos
`;
assert.deepEqual(extractPrescriptionLines(numbered), ["Cinacalcete 30 mg", "Sevelâmer 800 mg"]);

const simple = "Losartana 50mg — 1 comprimido pela manhã\nDapagliflozina 10mg — 1 comprimido ao dia";
assert.ok(extractPrescriptionLines(simple).some((l) => /losartana/i.test(l)));
assert.ok(extractPrescriptionLines(simple).some((l) => /dapagliflozina/i.test(l)));

const noDoseNumber = "Atorvastatina 40 mg\ncomprimido(s) — via Oral — 1x ao dia — Uso contínuo";
assert.deepEqual(extractPrescriptionLines(noDoseNumber), ["Atorvastatina 40 mg"]);

const merged = mergeMedicationText("Losartana 50 mg", ["Losartana 50mg — 1 cp", "Atorvastatina 40 mg"]);
assert.match(merged, /Losartana/);
assert.match(merged, /Atorvastatina/);
assert.equal(merged.split("\n").filter((l) => /losartana/i.test(l)).length, 1);

assert.equal(isAvulsoPatientKey("avulso:abc"), true);
assert.equal(isAvulsoPatientKey("pid:1"), false);

const patients = [
  { name: "Maria Silva", email: "maria@meurim.com" },
  { name: "João Souza", email: "joao@meurim.com" },
  { name: "Maria Clara", email: "clara@meurim.com" },
];
assert.equal(matchDoctorPatient(patients, "João Souza")?.email, "joao@meurim.com");
assert.equal(matchDoctorPatient(patients, "joao@meurim.com")?.name, "João Souza");
assert.equal(matchDoctorPatient(patients, "Maria"), null, "dois nomes Maria — não vincula");
assert.equal(matchDoctorPatient(patients, "Maria Clara")?.email, "clara@meurim.com");
assert.equal(matchDoctorPatient(patients, "X"), null);

console.log("test-prescription-meds: ok");
