ALTER TABLE "Patient" ADD COLUMN "bloodType" TEXT;
ALTER TABLE "Patient" ADD COLUMN "allergies" TEXT;
ALTER TABLE "Patient" ADD COLUMN "chronicConditions" TEXT;
ALTER TABLE "Patient" ADD COLUMN "medications" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "arrivedAt" DATETIME;
ALTER TABLE "Appointment" ADD COLUMN "calledAt" DATETIME;

CREATE TABLE "Vital" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "heartRate" INTEGER,
    "weightKg" REAL,
    "heightCm" REAL,
    "temperature" REAL,
    "spo2" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Vital_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Vital_patientId_idx" ON "Vital"("patientId");

CREATE TABLE "Consultation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "consultedAt" DATETIME NOT NULL,
    "reason" TEXT,
    "anamnesis" TEXT,
    "diagnosis" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Consultation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Consultation_patientId_idx" ON "Consultation"("patientId");
CREATE INDEX "Consultation_consultedAt_idx" ON "Consultation"("consultedAt");

CREATE TABLE "Prescription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "consultationId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Prescription_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "Consultation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Prescription_consultationId_key" ON "Prescription"("consultationId");

CREATE TABLE "PrescriptionLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "prescriptionId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "medication" TEXT NOT NULL,
    "dosage" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "duration" TEXT NOT NULL,
    "instructions" TEXT,
    CONSTRAINT "PrescriptionLine_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PrescriptionLine_prescriptionId_idx" ON "PrescriptionLine"("prescriptionId");

CREATE TABLE "Certificate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "issuedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Certificate_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Certificate_patientId_idx" ON "Certificate"("patientId");

CREATE TABLE "ClinicProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "specialty" TEXT,
    "doctorName" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "taxId" TEXT,
    "footerNote" TEXT
);
INSERT INTO "ClinicProfile" ("id", "name", "specialty") VALUES ('clinic', 'Cabinet Médical', 'Médecine générale');
