import { cashDue, dossierStatus, signedAmount } from '@shared/money'
import type { DossierStatus, PatientDto, PaymentDto, SessionDto } from '@shared/types'

export interface PatientLedger {
  patientId: string
  name: string
  phone: string
  billed: number
  collected: number
  due: number
  status: DossierStatus | null
}

export function buildLedgers(
  patients: PatientDto[],
  sessions: SessionDto[],
  payments: PaymentDto[],
): PatientLedger[] {
  const billed = new Map<string, number>()
  const collected = new Map<string, number>()
  for (const session of sessions) {
    if (session.status === 'CANCELLED') {
      continue
    }
    billed.set(session.patientId, (billed.get(session.patientId) ?? 0) + session.price)
  }
  for (const payment of payments) {
    collected.set(
      payment.patientId,
      (collected.get(payment.patientId) ?? 0) + signedAmount(payment.kind, payment.amount),
    )
  }

  return patients.map((patient) => {
    const patientBilled = billed.get(patient.id) ?? 0
    const patientCollected = collected.get(patient.id) ?? 0
    return {
      patientId: patient.id,
      name: patient.fullName,
      phone: patient.phone,
      billed: patientBilled,
      collected: patientCollected,
      due: cashDue(patientBilled, patientCollected),
      status: dossierStatus(patientBilled, patientCollected),
    }
  })
}

export function matchesPerson(name: string, phone: string, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  if (name.toLowerCase().includes(needle)) {
    return true
  }
  const digits = needle.replace(/\D/g, '')
  if (digits.length > 0 && phone.replace(/\D/g, '').includes(digits)) {
    return true
  }
  return phone.toLowerCase().includes(needle)
}

export function refundLeft(payment: PaymentDto, payments: PaymentDto[]): number {
  switch (payment.kind) {
    case 'PAYMENT':
      break
    case 'REFUND':
      return 0
    default: {
      const exhaustive: never = payment.kind
      return exhaustive
    }
  }
  const used = payments
    .filter((item) => item.kind === 'REFUND' && item.reversesId === payment.id)
    .reduce((sum, item) => sum + item.amount, 0)
  return Math.max(0, payment.amount - used)
}
