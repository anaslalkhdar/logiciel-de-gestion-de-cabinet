import { appointmentStatusLabels, dossierStatusLabels, sessionStatusLabels } from '@shared/labels'
import type { AppointmentStatus, DossierStatus, SessionStatus } from '@shared/types'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const sessionTones: Record<SessionStatus, string> = {
  SCHEDULED: 'border-transparent bg-[var(--status-scheduled)] text-[var(--status-scheduled-foreground)]',
  COMPLETED: 'border-transparent bg-[var(--status-completed)] text-[var(--status-completed-foreground)]',
  CANCELLED: 'border-transparent bg-[var(--status-cancelled)] text-[var(--status-cancelled-foreground)]',
}

const appointmentTones: Record<AppointmentStatus, string> = {
  SCHEDULED: 'border-transparent bg-[var(--status-scheduled)] text-[var(--status-scheduled-foreground)]',
  WAITING: 'border-transparent bg-[var(--status-waiting)] text-[var(--status-waiting-foreground)]',
  IN_CONSULTATION: 'border-transparent bg-[var(--status-active)] text-[var(--status-active-foreground)]',
  COMPLETED: 'border-transparent bg-[var(--status-completed)] text-[var(--status-completed-foreground)]',
  CANCELLED: 'border-transparent bg-[var(--status-cancelled)] text-[var(--status-cancelled-foreground)]',
  NO_SHOW: 'border-transparent bg-[var(--status-alert)] text-[var(--status-alert-foreground)]',
}

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  return <Badge className={cn(sessionTones[status])}>{sessionStatusLabels[status]}</Badge>
}

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  return <Badge className={cn(appointmentTones[status])}>{appointmentStatusLabels[status]}</Badge>
}

const dossierTones: Record<DossierStatus, string> = {
  PAID: 'border-transparent bg-[var(--status-completed)] text-[var(--status-completed-foreground)]',
  PARTIAL: 'border-transparent bg-[var(--status-waiting)] text-[var(--status-waiting-foreground)]',
  UNPAID: 'border-transparent bg-[var(--status-unpaid)] text-[var(--status-unpaid-foreground)]',
}

export function DossierStatusBadge({ status }: { status: DossierStatus }) {
  return <Badge className={cn(dossierTones[status])}>{dossierStatusLabels[status]}</Badge>
}

export function PaidBadge({ paid }: { paid: boolean }) {
  return (
    <Badge
      className={cn(
        'border-transparent',
        paid
          ? 'bg-[var(--status-completed)] text-[var(--status-completed-foreground)]'
          : 'bg-[var(--status-unpaid)] text-[var(--status-unpaid-foreground)]',
      )}
    >
      {paid ? 'Payée' : 'Impayée'}
    </Badge>
  )
}
