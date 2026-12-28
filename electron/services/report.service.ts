import { dayLabel, eachDay, monthLabel, parseDateOnly, toDateOnly } from '@shared/dates'
import { paymentMethodLabels } from '@shared/labels'
import { dossierStatus, signedAmount } from '@shared/money'
import type { DossierStatus, MonthPoint, PaymentMethod, ReportData } from '@shared/types'
import { reportRangeSchema } from '@shared/validation'
import { getPrisma } from '../database/registry'
import { AppError } from '../errors'
import { parseInput } from '../parse'
import { getCabinetSummary } from './billing'

const methodOrder: PaymentMethod[] = ['CASH', 'CARD', 'BANK_TRANSFER', 'CHECK', 'OTHER']

function countStatus(status: DossierStatus | null, counts: Record<DossierStatus, number>): void {
  switch (status) {
    case 'PAID':
      counts.PAID += 1
      return
    case 'PARTIAL':
      counts.PARTIAL += 1
      return
    case 'UNPAID':
      counts.UNPAID += 1
      return
    case null:
      return
    default: {
      const exhaustive: never = status
      throw new Error(exhaustive)
    }
  }
}

export async function getReport(input: unknown): Promise<ReportData> {
  const data = parseInput(reportRangeSchema, input)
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
  const prisma = getPrisma()

  const [
    payments,
    sessions,
    cancelledSessions,
    newPatients,
    patientCount,
    summary,
    appointments,
    consultations,
    allSessions,
    allPayments,
  ] = await Promise.all([
    prisma.payment.findMany({
      where: { paymentDate: { gte: from, lt: end } },
      select: { paymentDate: true, amount: true, kind: true, paymentMethod: true },
    }),
    prisma.session.findMany({
      where: { date: { gte: from, lt: end }, status: { not: 'CANCELLED' } },
      select: {
        paid: true,
        status: true,
        patientId: true,
        patient: { select: { createdAt: true } },
      },
    }),
    prisma.session.count({
      where: { date: { gte: from, lt: end }, status: 'CANCELLED' },
    }),
    prisma.patient.count({ where: { createdAt: { gte: from, lt: end } } }),
    prisma.patient.count(),
    getCabinetSummary(),
    prisma.appointment.findMany({
      where: { date: { gte: from, lt: end }, status: { in: ['NO_SHOW', 'CANCELLED'] } },
      select: { status: true },
    }),
    prisma.consultation.findMany({
      where: { consultedAt: { gte: from, lt: end } },
      select: { reason: true },
    }),
    prisma.session.findMany({
      where: { status: { not: 'CANCELLED' } },
      select: { patientId: true, price: true },
    }),
    prisma.payment.findMany({
      select: { patientId: true, amount: true, kind: true },
    }),
  ])

  const byDay = new Map<string, number>()
  const byMonth = new Map<string, number>()
  const byMethod = new Map<PaymentMethod, number>()
  let collected = 0
  let refunds = 0
  for (const payment of payments) {
    const amount = signedAmount(payment.kind, payment.amount)
    collected += amount
    if (payment.kind === 'REFUND') {
      refunds += payment.amount
    }
    const day = toDateOnly(payment.paymentDate)
    const month = day?.slice(0, 7)
    if (day) {
      byDay.set(day, (byDay.get(day) ?? 0) + amount)
    }
    if (month) {
      byMonth.set(month, (byMonth.get(month) ?? 0) + amount)
    }
    byMethod.set(payment.paymentMethod, (byMethod.get(payment.paymentMethod) ?? 0) + amount)
  }

  const days = eachDay(data.from, data.to)
  const dailyRevenue: MonthPoint[] =
    days.length <= 62
      ? days.map((day) => ({ label: dayLabel(day), value: byDay.get(day) ?? 0 }))
      : [...byDay.entries()].map(([day, value]) => ({ label: dayLabel(day), value }))

  const monthlyRevenue: MonthPoint[] = [...byMonth.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, value]) => ({ label: monthLabel(month), value }))

  const methodPoints = methodOrder
    .filter((method) => (byMethod.get(method) ?? 0) !== 0)
    .map((method) => ({ label: paymentMethodLabels[method], value: byMethod.get(method) ?? 0 }))

  const acts = new Map<string, number>()
  for (const consultation of consultations) {
    const label = consultation.reason?.trim() || 'Motif non précisé'
    acts.set(label, (acts.get(label) ?? 0) + 1)
  }
  const topActs = [...acts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'fr'))
    .slice(0, 5)
    .map(([label, value]) => ({ label, value }))

  const seenPatients = new Set<string>()
  let returningPatients = 0
  for (const session of sessions) {
    if (seenPatients.has(session.patientId)) {
      continue
    }
    seenPatients.add(session.patientId)
    if (session.patient.createdAt < from) {
      returningPatients += 1
    }
  }

  const billedByPatient = new Map<string, number>()
  const collectedByPatient = new Map<string, number>()
  for (const session of allSessions) {
    billedByPatient.set(session.patientId, (billedByPatient.get(session.patientId) ?? 0) + session.price)
  }
  for (const payment of allPayments) {
    collectedByPatient.set(
      payment.patientId,
      (collectedByPatient.get(payment.patientId) ?? 0) + signedAmount(payment.kind, payment.amount),
    )
  }
  const counts: Record<DossierStatus, number> = { PAID: 0, PARTIAL: 0, UNPAID: 0 }
  const patientIds = new Set([...billedByPatient.keys(), ...collectedByPatient.keys()])
  for (const patientId of patientIds) {
    countStatus(
      dossierStatus(billedByPatient.get(patientId) ?? 0, collectedByPatient.get(patientId) ?? 0),
      counts,
    )
  }

  return {
    from: data.from,
    to: data.to,
    dailyRevenue,
    monthlyRevenue,
    patientCount,
    newPatients,
    sessionCount: sessions.length,
    paidSessions: sessions.filter((session) => session.paid).length,
    unpaidSessions: sessions.filter((session) => !session.paid).length,
    totalAmount: summary.totalAmount,
    paidAmount: summary.paidAmount,
    remainingAmount: Math.max(0, summary.totalAmount - summary.remainingAmount - summary.paidAmount),
    collected,
    refunds,
    byMethod: methodPoints,
    paidDossiers: counts.PAID,
    partialDossiers: counts.PARTIAL,
    unpaidDossiers: counts.UNPAID,
    completedSessions: sessions.filter((session) => session.status === 'COMPLETED').length,
    cancelledSessions,
    noShowAppointments: appointments.filter((appointment) => appointment.status === 'NO_SHOW').length,
    cancelledAppointments: appointments.filter((appointment) => appointment.status === 'CANCELLED').length,
    returningPatients,
    consultationCount: consultations.length,
    topActs,
  }
}
