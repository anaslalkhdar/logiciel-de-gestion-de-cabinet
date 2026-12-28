import { formatDate } from '@shared/dates'
import { paymentKindLabels } from '@shared/labels'
import { cashDue, formatMad, signedAmount } from '@shared/money'
import type { ClinicProfileDto, PaymentDto } from '@shared/types'
import type { PrintJob } from '@/components/print-document'

export function buildReceipt(input: {
  clinic: ClinicProfileDto
  patientName: string
  payment: PaymentDto
  billed: number
  collected: number
}): PrintJob {
  const signed = signedAmount(input.payment.kind, input.payment.amount)
  const lines = [
    `Type : ${paymentKindLabels[input.payment.kind]}`,
    'Règlement : Espèces',
    `Acte : ${input.payment.sessionLabel ?? 'Paiement global du dossier'}`,
    `Montant de ce règlement : ${formatMad(signed)}`,
    `Total des séances : ${formatMad(input.billed)}`,
    `Total encaissé : ${formatMad(input.collected)}`,
    `Reste à encaisser : ${formatMad(cashDue(input.billed, input.collected))}`,
  ]
  if (input.payment.notes) {
    lines.push(`Note : ${input.payment.notes}`)
  }

  return {
    title: input.payment.kind === 'REFUND' ? 'Reçu de remboursement' : 'Reçu',
    patientName: input.patientName,
    clinic: input.clinic,
    meta: [formatDate(input.payment.paymentDate)],
    sections: [{ heading: 'Règlement', text: lines.join('\n') }],
  }
}
