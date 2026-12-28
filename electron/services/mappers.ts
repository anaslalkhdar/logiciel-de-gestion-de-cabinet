import type { Appointment, Patient, Payment, PaymentEvent, Session, SessionProgram } from '@prisma/client'
import { sessionLabel } from '@shared/labels'
import { toDateOnly } from '@shared/dates'
import type { AppointmentDto, PatientDto, PaymentDto, SessionDto } from '@shared/types'

export function fullName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.replace(/\s+/g, ' ').trim()
}

export function toPatientDto(patient: Patient): PatientDto {
  return {
    id: patient.id,
    firstName: patient.firstName,
    lastName: patient.lastName,
    fullName: fullName(patient.firstName, patient.lastName),
    dateOfBirth: toDateOnly(patient.dateOfBirth),
    phone: patient.phone,
    cin: patient.cin,
    address: patient.address,
    notes: patient.notes,
    bloodType: patient.bloodType,
    allergies: patient.allergies,
    chronicConditions: patient.chronicConditions,
    medications: patient.medications,
    createdAt: patient.createdAt.toISOString(),
    updatedAt: patient.updatedAt.toISOString(),
  }
}

export function toSessionDto(
  session: Session & { patient: Patient; program: SessionProgram | null },
  amountPaid = 0,
): SessionDto {
  const paidAmount = session.status === 'CANCELLED' ? 0 : Math.max(0, amountPaid)
  const amountDue =
    session.status === 'COMPLETED' ? Math.max(0, session.price - paidAmount) : 0

  return {
    id: session.id,
    patientId: session.patientId,
    patientName: fullName(session.patient.firstName, session.patient.lastName),
    programId: session.programId,
    programTotal: session.program?.totalSessions ?? null,
    sessionNumber: session.sessionNumber,
    date: toDateOnly(session.date),
    status: session.status,
    price: session.price,
    paid: session.status !== 'CANCELLED' && paidAmount >= session.price,
    amountPaid: paidAmount,
    amountDue,
    notes: session.notes,
  }
}

export function toPaymentDto(
  payment: Payment & {
    patient: Patient
    session: (Session & { program: SessionProgram | null }) | null
    events?: PaymentEvent[]
  },
): PaymentDto {
  return {
    id: payment.id,
    patientId: payment.patientId,
    patientName: fullName(payment.patient.firstName, payment.patient.lastName),
    phone: payment.patient.phone,
    sessionId: payment.sessionId,
    sessionLabel: payment.session
      ? sessionLabel(payment.session.sessionNumber, payment.session.program?.totalSessions ?? null)
      : null,
    amount: payment.amount,
    paymentDate: toDateOnly(payment.paymentDate) ?? '',
    paymentMethod: payment.paymentMethod,
    kind: payment.kind,
    reversesId: payment.reversesId,
    notes: payment.notes,
    events: (payment.events ?? []).map((event) => ({
      id: event.id,
      action: event.action,
      detail: event.detail,
      createdAt: event.createdAt.toISOString(),
    })),
  }
}

export function toAppointmentDto(appointment: Appointment & { patient: Patient }): AppointmentDto {
  return {
    id: appointment.id,
    patientId: appointment.patientId,
    patientName: fullName(appointment.patient.firstName, appointment.patient.lastName),
    phone: appointment.patient.phone,
    date: toDateOnly(appointment.date) ?? '',
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    status: appointment.status,
    notes: appointment.notes,
    waitMinutes: waitMinutes(appointment),
  }
}

function waitMinutes(appointment: Appointment): number | null {
  if (!appointment.arrivedAt) {
    return null
  }

  if (appointment.status === 'WAITING') {
    return Math.max(0, Math.round((Date.now() - appointment.arrivedAt.getTime()) / 60000))
  }

  if (appointment.status === 'IN_CONSULTATION' && appointment.calledAt) {
    return Math.max(
      0,
      Math.round((appointment.calledAt.getTime() - appointment.arrivedAt.getTime()) / 60000),
    )
  }

  return null
}

export function emptyToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}
