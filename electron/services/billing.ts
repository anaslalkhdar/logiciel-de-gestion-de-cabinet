import { signedAmount } from '@shared/money'
import type { MoneySummary, PatientSummary } from '@shared/types'
import { getPrisma } from '../database/registry'

interface BillableSession {
  id: string
  price: number
  status: string
  sessionNumber: number
  createdAt: Date
}

interface BillablePayment {
  amount: number
  sessionId: string | null
}

export function allocatePayments(
  sessions: BillableSession[],
  payments: BillablePayment[],
): Map<string, number> {
  const active = sessions
    .filter((session) => session.status !== 'CANCELLED')
    .slice()
    .sort((left, right) => {
      const leftRank = left.status === 'COMPLETED' ? 0 : 1
      const rightRank = right.status === 'COMPLETED' ? 0 : 1
      if (leftRank !== rightRank) {
        return leftRank - rightRank
      }
      if (left.sessionNumber !== right.sessionNumber) {
        return left.sessionNumber - right.sessionNumber
      }
      return left.createdAt.getTime() - right.createdAt.getTime()
    })
  const credits = payments.filter((payment) => payment.amount > 0)
  const refunds = payments.filter((payment) => payment.amount < 0)
  const applied = new Map(active.map((session) => [session.id, 0]))
  let pool = 0

  for (const payment of credits) {
    const target = payment.sessionId && applied.has(payment.sessionId) ? payment.sessionId : null
    if (!target) {
      pool += payment.amount
      continue
    }

    const price = active.find((session) => session.id === target)?.price ?? 0
    const room = Math.max(0, price - (applied.get(target) ?? 0))
    const used = Math.min(Math.max(0, payment.amount), room)
    applied.set(target, (applied.get(target) ?? 0) + used)
    pool += payment.amount - used
  }

  for (const session of active) {
    const room = Math.max(0, session.price - (applied.get(session.id) ?? 0))
    if (room === 0 || pool <= 0) {
      continue
    }
    const used = Math.min(room, pool)
    applied.set(session.id, (applied.get(session.id) ?? 0) + used)
    pool -= used
  }

  for (const refund of refunds) {
    let left = -refund.amount
    const target = refund.sessionId && applied.has(refund.sessionId) ? refund.sessionId : null
    if (target) {
      const current = applied.get(target) ?? 0
      const taken = Math.min(current, left)
      applied.set(target, current - taken)
      left -= taken
    }
    for (const session of [...active].reverse()) {
      if (left <= 0) {
        break
      }
      const current = applied.get(session.id) ?? 0
      const taken = Math.min(current, left)
      applied.set(session.id, current - taken)
      left -= taken
    }
  }

  return applied
}

export async function sessionBalances(
  patientIds: string[],
): Promise<Map<string, Map<string, number>>> {
  const uniqueIds = [...new Set(patientIds)]
  const result = new Map<string, Map<string, number>>()
  if (uniqueIds.length === 0) {
    return result
  }

  const prisma = getPrisma()
  const [sessions, payments] = await Promise.all([
    prisma.session.findMany({ where: { patientId: { in: uniqueIds } } }),
    prisma.payment.findMany({ where: { patientId: { in: uniqueIds } } }),
  ])

  for (const patientId of uniqueIds) {
    result.set(
      patientId,
      allocatePayments(
        sessions.filter((session) => session.patientId === patientId),
        payments
          .filter((payment) => payment.patientId === patientId)
          .map((payment) => ({
            amount: signedAmount(payment.kind, payment.amount),
            sessionId: payment.sessionId,
          })),
      ),
    )
  }

  return result
}

export async function refreshPaidFlags(patientId: string): Promise<void> {
  const prisma = getPrisma()
  const sessions = await prisma.session.findMany({ where: { patientId } })
  const payments = await prisma.payment.findMany({ where: { patientId } })
  const applied = allocatePayments(
    sessions,
    payments.map((payment) => ({
      amount: signedAmount(payment.kind, payment.amount),
      sessionId: payment.sessionId,
    })),
  )

  for (const session of sessions) {
    const paid = session.status !== 'CANCELLED' && (applied.get(session.id) ?? 0) >= session.price
    if (session.paid !== paid) {
      await prisma.session.update({ where: { id: session.id }, data: { paid } })
    }
  }

  await prisma.session.updateMany({
    where: { patientId, status: 'CANCELLED', paid: true },
    data: { paid: false },
  })
}

export async function getPatientSummary(patientId: string): Promise<PatientSummary> {
  const prisma = getPrisma()
  const [sessions, programs] = await Promise.all([
    prisma.session.findMany({ where: { patientId } }),
    prisma.sessionProgram.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  const active = sessions.filter((session) => session.status !== 'CANCELLED')
  const completed = active.filter((session) => session.status === 'COMPLETED')
  const scheduled = active.filter((session) => session.status === 'SCHEDULED')
  const prices = new Set(active.map((session) => session.price))
  const totalAmount = active.reduce((sum, session) => sum + session.price, 0)
  const paidAmount = completed.reduce((sum, session) => sum + session.price, 0)

  return {
    totalSessions: active.length,
    completedSessions: completed.length,
    remainingSessions: scheduled.length,
    pricePerSession:
      prices.size === 1
        ? [...prices][0]
        : programs.length === 1
          ? programs[0].pricePerSession
          : null,
    totalAmount,
    paidAmount,
    remainingAmount: scheduled.reduce((sum, session) => sum + session.price, 0),
  }
}

export async function getCabinetSummary(): Promise<MoneySummary> {
  const prisma = getPrisma()
  const [sessions, payments] = await Promise.all([
    prisma.session.findMany({
      where: { status: { not: 'CANCELLED' } },
      select: { price: true, status: true },
    }),
    prisma.payment.findMany({ select: { amount: true, kind: true } }),
  ])
  const totalAmount = sessions.reduce((sum, session) => sum + session.price, 0)
  const paidAmount = payments.reduce(
    (sum, payment) => sum + signedAmount(payment.kind, payment.amount),
    0,
  )
  const remainingAmount = sessions
    .filter((session) => session.status === 'SCHEDULED')
    .reduce((sum, session) => sum + session.price, 0)

  return {
    totalAmount,
    paidAmount,
    remainingAmount,
  }
}
