import { bodyMassIndex } from '@shared/clinical'
import { generalPracticeSpecialty } from '@shared/labels'
import { parseDateOnly } from '@shared/dates'
import type { ClinicProfileDto, ConsultationDto, VitalDto } from '@shared/types'
import {
  certificateSchema,
  clinicSchema,
  consultationSchema,
  vitalSchema,
} from '@shared/validation'
import { flushDatabase, getPrisma } from '../database/registry'
import { AppError } from '../errors'
import { parseInput } from '../parse'
import { emptyToNull } from './mappers'

const clinicId = 'clinic'

function optionalInt(value: string, label: string, min: number, max: number): number | null {
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new AppError(`${label} est hors limites.`)
  }

  return parsed
}

function optionalDecimal(value: string, label: string, min: number, max: number): number | null {
  const trimmed = value.trim().replace(',', '.')
  if (!trimmed) {
    return null
  }

  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new AppError(`${label} est hors limites.`)
  }

  return Math.round(parsed * 10) / 10
}

function toClinic(profile: {
  name: string
  specialty: string | null
  doctorName: string | null
  address: string | null
  phone: string | null
  taxId: string | null
  footerNote: string | null
}): ClinicProfileDto {
  return {
    name: profile.name,
    specialty: profile.specialty,
    doctorName: profile.doctorName,
    address: profile.address,
    phone: profile.phone,
    taxId: profile.taxId,
    footerNote: profile.footerNote,
  }
}

export async function getClinicProfile(): Promise<ClinicProfileDto> {
  const prisma = getPrisma()
  const existing = await prisma.clinicProfile.findUnique({ where: { id: clinicId } })
  if (existing) {
    if (existing.specialty?.trim()) {
      return toClinic(existing)
    }
    const updated = await prisma.clinicProfile.update({
      where: { id: clinicId },
      data: { specialty: generalPracticeSpecialty },
    })
    await flushDatabase()
    return toClinic(updated)
  }

  const created = await prisma.clinicProfile.create({
    data: { id: clinicId, name: 'Cabinet Médical', specialty: generalPracticeSpecialty },
  })
  await flushDatabase()
  return toClinic(created)
}

export async function saveClinicProfile(input: unknown): Promise<ClinicProfileDto> {
  const data = parseInput(clinicSchema, input)
  const profile = await getPrisma().clinicProfile.upsert({
    where: { id: clinicId },
    create: {
      id: clinicId,
      name: data.name,
      specialty: emptyToNull(data.specialty),
      doctorName: emptyToNull(data.doctorName),
      address: emptyToNull(data.address),
      phone: emptyToNull(data.phone),
      taxId: emptyToNull(data.taxId),
      footerNote: emptyToNull(data.footerNote),
    },
    update: {
      name: data.name,
      specialty: emptyToNull(data.specialty),
      doctorName: emptyToNull(data.doctorName),
      address: emptyToNull(data.address),
      phone: emptyToNull(data.phone),
      taxId: emptyToNull(data.taxId),
      footerNote: emptyToNull(data.footerNote),
    },
  })
  await flushDatabase()
  return toClinic(profile)
}

export async function createVital(input: unknown): Promise<VitalDto> {
  const data = parseInput(vitalSchema, input)
  const patient = await getPrisma().patient.findUnique({ where: { id: data.patientId } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }

  const vital = {
    systolic: optionalInt(data.systolic, 'La tension systolique', 50, 260),
    diastolic: optionalInt(data.diastolic, 'La tension diastolique', 30, 180),
    heartRate: optionalInt(data.heartRate, 'La fréquence cardiaque', 20, 250),
    weightKg: optionalDecimal(data.weightKg, 'Le poids', 1, 400),
    heightCm: optionalDecimal(data.heightCm, 'La taille', 30, 250),
    temperature: optionalDecimal(data.temperature, 'La température', 30, 45),
    spo2: optionalInt(data.spo2, 'La SpO2', 50, 100),
  }
  if (Object.values(vital).every((value) => value === null)) {
    throw new AppError('Saisissez au moins une constante.')
  }

  const created = await getPrisma().vital.create({
    data: { patientId: data.patientId, ...vital },
  })
  await flushDatabase()
  return {
    id: created.id,
    recordedAt: created.recordedAt.toISOString(),
    ...vital,
    bmi: bodyMassIndex(vital.weightKg, vital.heightCm),
  }
}

export async function createConsultation(input: unknown): Promise<ConsultationDto> {
  const data = parseInput(consultationSchema, input)
  const prisma = getPrisma()
  const patient = await prisma.patient.findUnique({ where: { id: data.patientId } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }

  let consultedAt: Date
  try {
    consultedAt = parseDateOnly(data.consultedAt)
  } catch {
    throw new AppError('Date de consultation invalide.')
  }

  const lines = data.lines
    .map((line) => ({
      medication: line.medication.trim(),
      dosage: line.dosage.trim(),
      frequency: line.frequency.trim(),
      duration: line.duration.trim(),
      instructions: emptyToNull(line.instructions),
    }))
    .filter((line) => line.medication.length > 0)

  for (const line of lines) {
    if (!line.dosage || !line.frequency || !line.duration) {
      throw new AppError('Chaque médicament doit avoir une posologie, une fréquence et une durée.')
    }
  }

  const consultation = await prisma.consultation.create({
    data: {
      patientId: data.patientId,
      consultedAt,
      reason: emptyToNull(data.reason),
      anamnesis: emptyToNull(data.anamnesis),
      diagnosis: emptyToNull(data.diagnosis),
      notes: emptyToNull(data.notes),
      ...(lines.length > 0
        ? {
            prescription: {
              create: {
                lines: {
                  create: lines.map((line, index) => ({ ...line, sortOrder: index + 1 })),
                },
              },
            },
          }
        : {}),
    },
    include: { prescription: { include: { lines: { orderBy: { sortOrder: 'asc' } } } } },
  })
  await flushDatabase()
  return {
    id: consultation.id,
    consultedAt: data.consultedAt,
    reason: consultation.reason,
    anamnesis: consultation.anamnesis,
    diagnosis: consultation.diagnosis,
    notes: consultation.notes,
    lines: (consultation.prescription?.lines ?? []).map((line) => ({
      medication: line.medication,
      dosage: line.dosage,
      frequency: line.frequency,
      duration: line.duration,
      instructions: line.instructions,
    })),
  }
}

export async function createCertificate(input: unknown): Promise<null> {
  const data = parseInput(certificateSchema, input)
  const prisma = getPrisma()
  const patient = await prisma.patient.findUnique({ where: { id: data.patientId } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }

  let issuedAt: Date
  try {
    issuedAt = parseDateOnly(data.issuedAt)
  } catch {
    throw new AppError('Date du document invalide.')
  }

  await prisma.certificate.create({
    data: {
      patientId: data.patientId,
      kind: data.kind,
      body: data.body.trim(),
      issuedAt,
    },
  })
  await flushDatabase()
  return null
}
