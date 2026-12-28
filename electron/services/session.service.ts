import { parseDateOnly } from '@shared/dates'
import type { SessionDto } from '@shared/types'
import { sessionListSchema, sessionProgramSchema, sessionUpdateSchema } from '@shared/validation'
import { getPrisma, flushDatabase } from '../database/registry'
import { AppError } from '../errors'
import { parseInput } from '../parse'
import { refreshPaidFlags, sessionBalances } from './billing'
import { emptyToNull, fullName, toSessionDto } from './mappers'

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

export async function listSessions(input: unknown): Promise<SessionDto[]> {
  const data = parseInput(sessionListSchema, input)
  const sessions = await getPrisma().session.findMany({
    where: {
      ...(data.patientId ? { patientId: data.patientId } : {}),
      ...(data.status === 'ALL' ? {} : { status: data.status }),
    },
    include: { patient: true, program: true },
    orderBy: [{ date: 'asc' }, { sessionNumber: 'asc' }],
  })

  const needle = normalize(data.query.trim())
  const filtered = needle
    ? sessions.filter((session) =>
        normalize(fullName(session.patient.firstName, session.patient.lastName)).includes(needle),
      )
    : sessions

  const balances = await sessionBalances(filtered.map((session) => session.patientId))
  return filtered.map((session) =>
    toSessionDto(session, balances.get(session.patientId)?.get(session.id) ?? 0),
  )
}

export async function createSessionProgram(input: unknown): Promise<null> {
  const data = parseInput(sessionProgramSchema, input)
  const prisma = getPrisma()
  const patient = await prisma.patient.findUnique({ where: { id: data.patientId } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }

  await prisma.$transaction(async (tx) => {
    const program = await tx.sessionProgram.create({
      data: {
        patientId: data.patientId,
        totalSessions: data.totalSessions,
        pricePerSession: data.pricePerSession,
      },
    })

    let start: Date
    try {
      start = parseDateOnly(data.startDate)
    } catch {
      throw new AppError('Date de début invalide.')
    }

    await tx.session.createMany({
      data: Array.from({ length: data.totalSessions }, (_, index) => {
        const date = new Date(start)
        date.setDate(start.getDate() + index)
        return {
          patientId: data.patientId,
          programId: program.id,
          sessionNumber: index + 1,
          date,
          price: data.pricePerSession,
          status: 'SCHEDULED' as const,
          paid: false,
        }
      }),
    })
  })

  await refreshPaidFlags(data.patientId)
  await flushDatabase()
  return null
}

export async function updateSession(input: unknown): Promise<SessionDto> {
  const data = parseInput(sessionUpdateSchema, input)
  const prisma = getPrisma()
  const existing = await prisma.session.findUnique({ where: { id: data.id } })
  if (!existing) {
    throw new AppError('Séance introuvable.')
  }

  let date = emptyToNull(data.date)
  let parsedDate: Date | null = existing.date
  if (date) {
    try {
      parsedDate = parseDateOnly(date)
    } catch {
      throw new AppError('Date de séance invalide.')
    }
  } else if (data.status === 'COMPLETED' && !existing.date) {
    const local = new Date()
    const month = String(local.getMonth() + 1).padStart(2, '0')
    const day = String(local.getDate()).padStart(2, '0')
    parsedDate = parseDateOnly(`${local.getFullYear()}-${month}-${day}`)
  }

  const session = await prisma.session.update({
    where: { id: data.id },
    data: {
      status: data.status,
      date: parsedDate,
      notes: emptyToNull(data.notes),
    },
    include: { patient: true, program: true },
  })

  await refreshPaidFlags(existing.patientId)

  const refreshed = await prisma.session.findUniqueOrThrow({
    where: { id: session.id },
    include: { patient: true, program: true },
  })
  const balances = await sessionBalances([existing.patientId])
  await flushDatabase()
  return toSessionDto(refreshed, balances.get(existing.patientId)?.get(refreshed.id) ?? 0)
}

export async function deleteSession(id: string): Promise<null> {
  const prisma = getPrisma()
  const existing = await prisma.session.findUnique({ where: { id } })
  if (!existing) {
    throw new AppError('Séance introuvable.')
  }

  await prisma.session.delete({ where: { id } })
  await refreshPaidFlags(existing.patientId)
  await flushDatabase()
  return null
}
