import { bodyMassIndex } from '@shared/clinical'
import { parseDateOnly, toDateOnly } from '@shared/dates'
import type { PatientDto, PatientFile, ProgramDto } from '@shared/types'
import { patientQuerySchema, patientSchema, patientUpdateSchema } from '@shared/validation'
import { flushDatabase, getPrisma } from '../database/registry'
import { AppError } from '../errors'
import { parseInput } from '../parse'
import { getPatientSummary, sessionBalances } from './billing'
import { emptyToNull, fullName, toPatientDto, toPaymentDto, toSessionDto } from './mappers'

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

function normalizeCin(value: string): string | null {
  const compact = value.replace(/\s+/g, '').toUpperCase()
  return compact.length === 0 ? null : compact
}

async function assertCinAvailable(cin: string | null, ignoreId?: string): Promise<void> {
  if (!cin) {
    return
  }

  const existing = await getPrisma().patient.findFirst({
    where: { cin, ...(ignoreId ? { id: { not: ignoreId } } : {}) },
  })
  if (existing) {
    throw new AppError('Ce CIN est déjà utilisé par un autre patient.')
  }
}

function dateOrNull(value: string): Date | null {
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  try {
    return parseDateOnly(trimmed)
  } catch {
    throw new AppError('Date de naissance invalide.')
  }
}

function patientData(input: {
  firstName: string
  lastName: string
  phone: string
  cin: string
  dateOfBirth: string
  address: string
  notes: string
  bloodType: string
  allergies: string
  chronicConditions: string
  medications: string
}) {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone,
    cin: normalizeCin(input.cin),
    dateOfBirth: dateOrNull(input.dateOfBirth),
    address: emptyToNull(input.address),
    notes: emptyToNull(input.notes),
    bloodType: emptyToNull(input.bloodType),
    allergies: emptyToNull(input.allergies),
    chronicConditions: emptyToNull(input.chronicConditions),
    medications: emptyToNull(input.medications),
  }
}

export async function listPatients(input: unknown): Promise<PatientDto[]> {
  const { query } = parseInput(patientQuerySchema, input)
  const patients = await getPrisma().patient.findMany({
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  })
  const needle = normalize(query.trim())
  const phoneNeedle = query.replace(/\D/g, '')

  const filtered = needle
    ? patients.filter((patient) => {
        const matchesName =
          normalize(patient.firstName).includes(needle) ||
          normalize(patient.lastName).includes(needle) ||
          normalize(fullName(patient.firstName, patient.lastName)).includes(needle)
        const matchesPhone =
          phoneNeedle.length > 0 && patient.phone.replace(/\D/g, '').includes(phoneNeedle)
        const matchesCin = patient.cin !== null && normalize(patient.cin).includes(needle)
        return matchesName || matchesPhone || matchesCin
      })
    : patients

  return filtered.map(toPatientDto)
}

export async function getPatientFile(id: string): Promise<PatientFile> {
  const prisma = getPrisma()
  const patient = await prisma.patient.findUnique({ where: { id } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }

  const [programs, sessions, payments, summary, vitals, consultations, certificates] = await Promise.all([
    prisma.sessionProgram.findMany({
      where: { patientId: id },
      include: { sessions: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.session.findMany({
      where: { patientId: id },
      include: { patient: true, program: true },
      orderBy: [{ sessionNumber: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.payment.findMany({
      where: { patientId: id },
      include: {
        patient: true,
        session: { include: { program: true } },
        events: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { paymentDate: 'desc' },
    }),
    getPatientSummary(id),
    prisma.vital.findMany({ where: { patientId: id }, orderBy: { recordedAt: 'desc' } }),
    prisma.consultation.findMany({
      where: { patientId: id },
      include: { prescription: { include: { lines: { orderBy: { sortOrder: 'asc' } } } } },
      orderBy: { consultedAt: 'desc' },
    }),
    prisma.certificate.findMany({
      where: { patientId: id },
      orderBy: { issuedAt: 'desc' },
    }),
  ])
  const applied = (await sessionBalances([id])).get(id) ?? new Map<string, number>()

  const programDtos: ProgramDto[] = programs.map((program) => {
    const active = program.sessions.filter((session) => session.status !== 'CANCELLED')
    return {
      id: program.id,
      totalSessions: program.totalSessions,
      pricePerSession: program.pricePerSession,
      completedSessions: active.filter((session) => session.status === 'COMPLETED').length,
      remainingSessions: active.filter((session) => session.status === 'SCHEDULED').length,
      createdAt: program.createdAt.toISOString(),
    }
  })

  return {
    patient: toPatientDto(patient),
    summary,
    programs: programDtos,
    sessions: sessions.map((session) => toSessionDto(session, applied.get(session.id) ?? 0)),
    payments: payments.map(toPaymentDto),
    vitals: vitals.map((vital) => ({
      id: vital.id,
      recordedAt: vital.recordedAt.toISOString(),
      systolic: vital.systolic,
      diastolic: vital.diastolic,
      heartRate: vital.heartRate,
      weightKg: vital.weightKg,
      heightCm: vital.heightCm,
      temperature: vital.temperature,
      spo2: vital.spo2,
      bmi: bodyMassIndex(vital.weightKg, vital.heightCm),
    })),
    consultations: consultations.map((consultation) => ({
      id: consultation.id,
      consultedAt: toDateOnly(consultation.consultedAt) ?? '',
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
    })),
    certificates: certificates.map((certificate) => ({
      id: certificate.id,
      kind: certificate.kind,
      body: certificate.body,
      issuedAt: toDateOnly(certificate.issuedAt) ?? '',
    })),
  }
}

export async function createPatient(input: unknown): Promise<PatientDto> {
  const data = parseInput(patientSchema, input)
  const record = patientData(data)
  await assertCinAvailable(record.cin)
  const patient = await getPrisma().patient.create({ data: record })
  await flushDatabase()
  return toPatientDto(patient)
}

export async function updatePatient(input: unknown): Promise<PatientDto> {
  const data = parseInput(patientUpdateSchema, input)
  const prisma = getPrisma()
  const existing = await prisma.patient.findUnique({ where: { id: data.id } })
  if (!existing) {
    throw new AppError('Patient introuvable.')
  }

  const record = patientData(data)
  await assertCinAvailable(record.cin, data.id)
  const patient = await prisma.patient.update({
    where: { id: data.id },
    data: record,
  })
  await flushDatabase()
  return toPatientDto(patient)
}

export async function deletePatient(id: string): Promise<null> {
  const prisma = getPrisma()
  const existing = await prisma.patient.findUnique({ where: { id } })
  if (!existing) {
    throw new AppError('Patient introuvable.')
  }

  await prisma.patient.delete({ where: { id } })
  await flushDatabase()
  return null
}
