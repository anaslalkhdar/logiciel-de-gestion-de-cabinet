ALTER TABLE "Patient" ADD COLUMN "cin" TEXT;
CREATE UNIQUE INDEX "Patient_cin_key" ON "Patient"("cin");
