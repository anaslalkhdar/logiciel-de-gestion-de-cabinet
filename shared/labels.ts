import type {
  AppointmentStatus,
  CertificateKind,
  DossierStatus,
  PaymentKind,
  PaymentMethod,
  SessionStatus,
} from './types'

export const sessionStatusLabels: Record<SessionStatus, string> = {
  SCHEDULED: 'Planifiée',
  COMPLETED: 'Effectuée',
  CANCELLED: 'Annulée',
}

export const appointmentStatusLabels: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Planifié',
  WAITING: 'En attente',
  IN_CONSULTATION: 'En séance',
  COMPLETED: 'Terminé',
  CANCELLED: 'Annulé',
  NO_SHOW: 'Absent',
}

export const generalPracticeSpecialty = 'Médecine générale'

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  CASH: 'Espèces',
  CARD: 'Carte bancaire',
  BANK_TRANSFER: 'Virement',
  CHECK: 'Chèque',
  OTHER: 'Autre',
}

export const paymentKindLabels: Record<PaymentKind, string> = {
  PAYMENT: 'Encaissement',
  REFUND: 'Remboursement',
}

export const dossierStatusLabels: Record<DossierStatus, string> = {
  PAID: 'Payé',
  PARTIAL: 'Partiel',
  UNPAID: 'Impayé',
}

export const certificateKindLabels: Record<CertificateKind, string> = {
  REST: 'Repos',
  FITNESS: 'Aptitude',
  SCHOOL: 'Scolarité',
  REFERRAL: 'Orientation',
  OTHER: 'Autre',
}

export function sessionLabel(sessionNumber: number, programTotal: number | null): string {
  if (programTotal) {
    return `Séance ${sessionNumber}/${programTotal}`
  }

  return `Séance ${sessionNumber}`
}
