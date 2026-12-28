import type { DossierStatus, PaymentKind } from './types'

export function formatMad(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(amount)} DH`
}

export function signedAmount(kind: PaymentKind, amount: number): number {
  switch (kind) {
    case 'PAYMENT':
      return amount
    case 'REFUND':
      return -amount
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

export function dossierStatus(billed: number, collected: number): DossierStatus | null {
  if (billed <= 0 && collected <= 0) {
    return null
  }
  if (collected <= 0) {
    return 'UNPAID'
  }
  if (billed > 0 && collected < billed) {
    return 'PARTIAL'
  }
  return 'PAID'
}

export function cashDue(billed: number, collected: number): number {
  return Math.max(0, billed - collected)
}
