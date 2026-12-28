import { parseDateOnly } from '@shared/dates'
import type { AppointmentDto } from '@shared/types'
import {
  appointmentRangeSchema,
  appointmentSchema,
  appointmentUpdateSchema,
  callNextSchema,
} from '@shared/validation'
import { flushDatabase, getPrisma } from '../database/registry'
import { AppError } from '../errors'
import { parseInput } from '../parse'
import { emptyToNull, toAppointmentDto } from './mappers'

function minutes(value: string): number {
  const [hours, mins] = value.split(':').map(Number)
  return hours * 60 + mins
}

async function assertNoOverlap(input: {
  patientId: string
  date: Date
  startTime: string
  endTime: string
  ignoreId?: string
}): Promise<void> {
  const existing = await getPrisma().appointment.findMany({
    where: {
      patientId: input.patientId,
      date: input.date,
      status: { notIn: ['CANCELLED', 'NO_SHOW'] },
      ...(input.ignoreId ? { id: { not: input.ignoreId } } : {}),
    },
  })

  const start = minutes(input.startTime)
  const end = minutes(input.endTime)
  const overlaps = existing.some(
    (appointment) => minutes(appointment.startTime) < end && start < minutes(appointment.endTime),
  )

  if (overlaps) {
    throw new AppError('Ce patient a déjà un rendez-vous sur ce créneau.')
  }
}

export async function listAppointments(input: unknown): Promise<AppointmentDto[]> {
  const data = parseInput(appointmentRangeSchema, input)
  let from: Date
  let to: Date
  try {
    from = parseDateOnly(data.from)
    to = parseDateOnly(data.to)
  } catch {
    throw new AppError('Période invalide.')
  }

  const end = new Date(to)
  end.setDate(end.getDate() + 1)

  const appointments = await getPrisma().appointment.findMany({
    where: { date: { gte: from, lt: end } },
    include: { patient: true },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  })

  return appointments.map(toAppointmentDto)
}

export async function createAppointment(input: unknown): Promise<AppointmentDto> {
  const data = parseInput(appointmentSchema, input)
  const prisma = getPrisma()
  const patient = await prisma.patient.findUnique({ where: { id: data.patientId } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }

  let date: Date
  try {
    date = parseDateOnly(data.date)
  } catch {
    throw new AppError('Date de rendez-vous invalide.')
  }

  await assertNoOverlap({
    patientId: data.patientId,
    date,
    startTime: data.startTime,
    endTime: data.endTime,
  })

  const appointment = await prisma.appointment.create({
    data: {
      patientId: data.patientId,
      date,
      startTime: data.startTime,
      endTime: data.endTime,
      notes: emptyToNull(data.notes),
      status: 'SCHEDULED',
    },
    include: { patient: true },
  })

  await flushDatabase()
  return toAppointmentDto(appointment)
}

export async function updateAppointment(input: unknown): Promise<AppointmentDto> {
  const data = parseInput(appointmentUpdateSchema, input)
  const prisma = getPrisma()
  const existing = await prisma.appointment.findUnique({ where: { id: data.id } })
  if (!existing) {
    throw new AppError('Rendez-vous introuvable.')
  }

  const patient = await prisma.patient.findUnique({ where: { id: data.patientId } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }

  let date: Date
  try {
    date = parseDateOnly(data.date)
  } catch {
    throw new AppError('Date de rendez-vous invalide.')
  }

  if (data.status !== 'CANCELLED' && data.status !== 'NO_SHOW') {
    await assertNoOverlap({
      patientId: data.patientId,
      date,
      startTime: data.startTime,
      endTime: data.endTime,
      ignoreId: data.id,
    })
  }

  const appointment = await prisma.appointment.update({
    where: { id: data.id },
    data: {
      patientId: data.patientId,
      date,
      startTime: data.startTime,
      endTime: data.endTime,
      status: data.status,
      notes: emptyToNull(data.notes),
      arrivedAt:
        (data.status === 'WAITING' || data.status === 'IN_CONSULTATION') && !existing.arrivedAt
          ? new Date()
          : existing.arrivedAt,
      calledAt:
        data.status === 'IN_CONSULTATION' && !existing.calledAt ? new Date() : existing.calledAt,
    },
    include: { patient: true },
  })

  await flushDatabase()
  return toAppointmentDto(appointment)
}

export async function callNextPatient(input: unknown): Promise<AppointmentDto | null> {
  const data = parseInput(callNextSchema, input)
  let day: Date
  try {
    day = parseDateOnly(data.date)
  } catch {
    throw new AppError('Date invalide.')
  }

  const end = new Date(day)
  end.setDate(end.getDate() + 1)
  const waiting = await getPrisma().appointment.findMany({
    where: { date: { gte: day, lt: end }, status: 'WAITING' },
    include: { patient: true },
    orderBy: [{ arrivedAt: 'asc' }, { startTime: 'asc' }],
  })
  const next = waiting[0]
  if (!next) {
    return null
  }

  const called = await getPrisma().appointment.update({
    where: { id: next.id },
    data: {
      status: 'IN_CONSULTATION',
      calledAt: new Date(),
      arrivedAt: next.arrivedAt ?? new Date(),
    },
    include: { patient: true },
  })
  await flushDatabase()
  return toAppointmentDto(called)
}
