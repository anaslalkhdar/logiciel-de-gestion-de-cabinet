import { recentMonths } from '@shared/dates'
import { signedAmount } from '@shared/money'
import type { DashboardData, MonthPoint } from '@shared/types'
import { getPrisma } from '../database/registry'
import { getCabinetSummary } from './billing'

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function fillMonths(counts: Map<string, number>): MonthPoint[] {
  return recentMonths(6).map((month) => ({
    label: month.label,
    value: counts.get(month.key) ?? 0,
  }))
}

export async function getDashboard(): Promise<DashboardData> {
  const prisma = getPrisma()
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const startMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const endMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  const chartStart = new Date(now.getFullYear(), now.getMonth() - 5, 1)

  const [
    patientCount,
    sessionsToday,
    sessionsCompletedToday,
    appointmentsToday,
    waitingToday,
    monthPayments,
    summary,
    patients,
    sessions,
    appointments,
    payments,
  ] = await Promise.all([
    prisma.patient.count(),
    prisma.session.count({
      where: { date: { gte: startToday, lt: endToday }, status: { not: 'CANCELLED' } },
    }),
    prisma.session.count({
      where: { date: { gte: startToday, lt: endToday }, status: 'COMPLETED' },
    }),
    prisma.appointment.count({
      where: {
        date: { gte: startToday, lt: endToday },
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
      },
    }),
    prisma.appointment.findMany({
      where: { date: { gte: startToday, lt: endToday }, status: 'WAITING' },
      select: { arrivedAt: true },
    }),
    prisma.payment.findMany({
      where: { paymentDate: { gte: startMonth, lt: endMonth } },
      select: { amount: true, kind: true },
    }),
    getCabinetSummary(),
    prisma.patient.findMany({
      where: { createdAt: { gte: chartStart } },
      select: { createdAt: true },
    }),
    prisma.session.findMany({
      where: { date: { gte: chartStart }, status: { not: 'CANCELLED' } },
      select: { date: true },
    }),
    prisma.appointment.findMany({
      where: { date: { gte: chartStart }, status: { not: 'CANCELLED' } },
      select: { date: true },
    }),
    prisma.payment.findMany({
      where: { paymentDate: { gte: chartStart } },
      select: { paymentDate: true, amount: true, kind: true },
    }),
  ])

  const revenue = new Map<string, number>()
  const sessionCounts = new Map<string, number>()
  const patientCounts = new Map<string, number>()
  const appointmentCounts = new Map<string, number>()

  for (const payment of payments) {
    const key = monthKey(payment.paymentDate)
    revenue.set(key, (revenue.get(key) ?? 0) + signedAmount(payment.kind, payment.amount))
  }
  for (const session of sessions) {
    if (!session.date) continue
    const key = monthKey(session.date)
    sessionCounts.set(key, (sessionCounts.get(key) ?? 0) + 1)
  }
  for (const patient of patients) {
    const key = monthKey(patient.createdAt)
    patientCounts.set(key, (patientCounts.get(key) ?? 0) + 1)
  }
  for (const appointment of appointments) {
    const key = monthKey(appointment.date)
    appointmentCounts.set(key, (appointmentCounts.get(key) ?? 0) + 1)
  }

  const waits = waitingToday
    .map((appointment) =>
      appointment.arrivedAt
        ? Math.max(0, Math.round((now.getTime() - appointment.arrivedAt.getTime()) / 60000))
        : null,
    )
    .filter((minutes): minutes is number => minutes !== null)
  const averageWaitMinutes = waits.length
    ? Math.round(waits.reduce((sum, minutes) => sum + minutes, 0) / waits.length)
    : 0

  return {
    patientCount,
    sessionsToday,
    sessionsCompletedToday,
    appointmentsToday,
    waitingCount: waitingToday.length,
    averageWaitMinutes,
    monthRevenue: monthPayments.reduce(
      (sum, payment) => sum + signedAmount(payment.kind, payment.amount),
      0,
    ),
    unpaidAmount: Math.max(0, summary.totalAmount - summary.remainingAmount - summary.paidAmount),
    revenueByMonth: fillMonths(revenue),
    sessionsByMonth: fillMonths(sessionCounts),
    patientsByMonth: fillMonths(patientCounts),
    appointmentsByMonth: fillMonths(appointmentCounts),
  }
}
