import { formatDate, parseDateOnly, toDateOnly } from '@shared/dates'
import { formatMad, signedAmount } from '@shared/money'
import type { PaymentDto } from '@shared/types'
import { paymentRefundSchema, paymentSchema, paymentUpdateSchema } from '@shared/validation'
import { flushDatabase, getPrisma } from '../database/registry'
import { AppError } from '../errors'
import { parseInput } from '../parse'
import { getCabinetSummary, refreshPaidFlags } from './billing'
import { emptyToNull, toPaymentDto } from './mappers'

const paymentInclude = {
  patient: true,
  session: { include: { program: true } },
  events: { orderBy: { createdAt: 'asc' as const } },
} as const

async function readPayment(id: string): Promise<PaymentDto> {
  const payment = await getPrisma().payment.findUniqueOrThrow({
    where: { id },
    include: paymentInclude,
  })
  return toPaymentDto(payment)
}

async function ledger(patientId: string, ignorePaymentId?: string): Promise<{
  billed: number
  collected: number
}> {
  const prisma = getPrisma()
  const [sessions, payments] = await Promise.all([
    prisma.session.findMany({
      where: { patientId, status: { not: 'CANCELLED' } },
      select: { price: true },
    }),
    prisma.payment.findMany({
      where: {
        patientId,
        ...(ignorePaymentId ? { id: { not: ignorePaymentId } } : {}),
      },
      select: { amount: true, kind: true },
    }),
  ])
  return {
    billed: sessions.reduce((sum, session) => sum + session.price, 0),
    collected: payments.reduce((sum, payment) => sum + signedAmount(payment.kind, payment.amount), 0),
  }
}

function assertWithinBalance(billed: number, collected: number, nextCollected: number): void {
  if (billed <= 0 || nextCollected <= billed) {
    return
  }
  const room = Math.max(0, billed - collected)
  if (room === 0) {
    throw new AppError("Ce dossier est déjà soldé. Il n'y a plus rien à encaisser.")
  }
  throw new AppError(
    `Le reste à encaisser est de ${formatMad(room)}. Saisissez ce montant, ou un montant plus petit.`,
  )
}

async function assertSession(patientId: string, sessionId: string): Promise<void> {
  if (!sessionId) {
    return
  }
  const session = await getPrisma().session.findUnique({ where: { id: sessionId } })
  if (!session || session.patientId !== patientId) {
    throw new AppError('Séance introuvable pour ce patient.')
  }
}

function parsePaymentDate(value: string): Date {
  try {
    return parseDateOnly(value)
  } catch {
    throw new AppError('Date de paiement invalide.')
  }
}

export async function listPayments(): Promise<PaymentDto[]> {
  const payments = await getPrisma().payment.findMany({
    include: paymentInclude,
    orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
  })
  return payments.map(toPaymentDto)
}

export async function getPaymentSummary() {
  return getCabinetSummary()
}

export async function createPayment(input: unknown): Promise<PaymentDto> {
  const data = parseInput(paymentSchema, input)
  const prisma = getPrisma()
  const patient = await prisma.patient.findUnique({ where: { id: data.patientId } })
  if (!patient) {
    throw new AppError('Patient introuvable.')
  }
  await assertSession(data.patientId, data.sessionId)
  const paymentDate = parsePaymentDate(data.paymentDate)
  const balances = await ledger(data.patientId)
  assertWithinBalance(balances.billed, balances.collected, balances.collected + data.amount)

  const created = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.create({
      data: {
        patientId: data.patientId,
        sessionId: data.sessionId || null,
        amount: data.amount,
        paymentDate,
        paymentMethod: 'CASH',
        kind: 'PAYMENT',
        notes: emptyToNull(data.notes),
      },
    })
    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        patientId: data.patientId,
        action: 'CREATED',
        detail: `Encaissement de ${formatMad(data.amount)} en espèces.`,
      },
    })
    return payment
  })

  await refreshPaidFlags(data.patientId)
  await flushDatabase()
  return readPayment(created.id)
}

export async function updatePayment(input: unknown): Promise<PaymentDto> {
  const data = parseInput(paymentUpdateSchema, input)
  const prisma = getPrisma()
  const payment = await prisma.payment.findUnique({ where: { id: data.id } })
  if (!payment) {
    throw new AppError('Paiement introuvable.')
  }
  if (data.patientId !== payment.patientId) {
    throw new AppError('Le patient de ce paiement ne peut pas être changé.')
  }
  await assertSession(payment.patientId, data.sessionId)
  const paymentDate = parsePaymentDate(data.paymentDate)
  const balances = await ledger(payment.patientId, payment.id)
  const nextCollected = balances.collected + signedAmount(payment.kind, data.amount)
  assertWithinBalance(balances.billed, balances.collected, nextCollected)

  const notes = emptyToNull(data.notes)
  const sessionId = data.sessionId || null
  const previousDate = toDateOnly(payment.paymentDate) ?? ''
  const changes: string[] = []
  if (payment.amount !== data.amount) {
    changes.push(`montant ${formatMad(payment.amount)} → ${formatMad(data.amount)}`)
  }
  if (previousDate !== data.paymentDate) {
    changes.push(`date ${formatDate(previousDate)} → ${formatDate(data.paymentDate)}`)
  }
  if ((payment.notes ?? '') !== (notes ?? '')) {
    changes.push('note modifiée')
  }
  if ((payment.sessionId ?? '') !== (sessionId ?? '')) {
    changes.push('séance rattachée modifiée')
  }

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        amount: data.amount,
        paymentDate,
        paymentMethod: 'CASH',
        sessionId,
        notes,
      },
    })
    if (changes.length > 0) {
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          patientId: payment.patientId,
          action: 'CORRECTED',
          detail: `Correction : ${changes.join(', ')}.`,
        },
      })
    }
  })

  if (payment.amount !== data.amount || (payment.sessionId ?? '') !== (sessionId ?? '')) {
    await refreshPaidFlags(payment.patientId)
  }
  await flushDatabase()
  return readPayment(payment.id)
}

export async function refundPayment(input: unknown): Promise<PaymentDto> {
  const data = parseInput(paymentRefundSchema, input)
  const prisma = getPrisma()
  const payment = await prisma.payment.findUnique({ where: { id: data.id } })
  if (!payment) {
    throw new AppError('Paiement introuvable.')
  }
  switch (payment.kind) {
    case 'PAYMENT':
      break
    case 'REFUND':
      throw new AppError("Choisissez l'encaissement d'origine. Un remboursement ne se rembourse pas.")
    default: {
      const exhaustive: never = payment.kind
      throw new AppError(String(exhaustive))
    }
  }

  const already = await prisma.payment.findMany({
    where: { reversesId: payment.id, kind: 'REFUND' },
    select: { amount: true },
  })
  const refunded = already.reduce((sum, refund) => sum + refund.amount, 0)
  const left = payment.amount - refunded
  if (left <= 0) {
    throw new AppError('Cet encaissement est déjà entièrement remboursé.')
  }
  if (data.amount > left) {
    throw new AppError(
      `Il reste ${formatMad(left)} à rembourser sur cet encaissement.`,
    )
  }

  const paymentDate = parsePaymentDate(data.paymentDate)
  const reason = data.reason.trim()
  const created = await prisma.$transaction(async (tx) => {
    const refund = await tx.payment.create({
      data: {
        patientId: payment.patientId,
        sessionId: payment.sessionId,
        amount: data.amount,
        paymentDate,
        paymentMethod: 'CASH',
        kind: 'REFUND',
        reversesId: payment.id,
        notes: reason,
      },
    })
    await tx.paymentEvent.create({
      data: {
        paymentId: refund.id,
        patientId: payment.patientId,
        action: 'CREATED',
        detail: `Remboursement de ${formatMad(data.amount)} : ${reason}`,
      },
    })
    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        patientId: payment.patientId,
        action: 'REFUNDED',
        detail: `Remboursement de ${formatMad(data.amount)} : ${reason}`,
      },
    })
    return refund
  })

  await refreshPaidFlags(payment.patientId)
  await flushDatabase()
  return readPayment(created.id)
}

export async function deletePayment(id: string): Promise<null> {
  const prisma = getPrisma()
  const payment = await prisma.payment.findUnique({ where: { id } })
  if (!payment) {
    throw new AppError('Paiement introuvable.')
  }
  const refunds = await prisma.payment.count({ where: { reversesId: id } })
  if (refunds > 0) {
    throw new AppError("Ce paiement a un remboursement. Il reste dans l'historique.")
  }

  await prisma.payment.delete({ where: { id } })
  await refreshPaidFlags(payment.patientId)
  await flushDatabase()
  return null
}
