import { Search } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { PatientDto } from '@shared/types'
import { Input } from '@/components/ui/input'
import { call, errorMessage } from '@/lib/call'
import type { CabinetIntent } from '@/lib/navigation'
import { useNavigation } from '@/lib/navigation'
import { cn } from '@/lib/utils'
import { getCabinetApi } from '@/services/ipc'

interface ActionItem {
  id: string
  label: string
  hint: string
  page: 'dashboard' | 'patients' | 'appointments' | 'payments' | 'reports' | 'settings'
  intent?: CabinetIntent
}

const actions: ActionItem[] = [
  { id: 'dashboard', label: 'Tableau de bord', hint: 'Aller à', page: 'dashboard' },
  { id: 'patients', label: 'Patients', hint: 'Aller à', page: 'patients' },
  { id: 'new-patient', label: 'Nouveau patient', hint: 'Créer', page: 'patients', intent: 'create-patient' },
  { id: 'appointments', label: 'Rendez-vous', hint: 'Aller à', page: 'appointments' },
  {
    id: 'new-appointment',
    label: 'Nouveau rendez-vous',
    hint: 'Créer',
    page: 'appointments',
    intent: 'create-appointment',
  },
  { id: 'payments', label: 'Paiements', hint: 'Aller à', page: 'payments' },
  { id: 'reports', label: 'Rapports', hint: 'Aller à', page: 'reports' },
  { id: 'settings', label: 'Paramètres', hint: 'Aller à', page: 'settings' },
]

type Row =
  | { key: string; kind: 'patient'; patient: PatientDto }
  | { key: string; kind: 'action'; action: ActionItem }

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigation = useNavigation()
  const [query, setQuery] = useState('')
  const [patients, setPatients] = useState<PatientDto[]>([])
  const [active, setActive] = useState(0)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onOpenChange, open])

  useEffect(() => {
    if (!open) {
      return
    }
    setQuery('')
    setActive(0)
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      void call(getCabinetApi().patients.list(query))
        .then((result) => {
          if (!cancelled) {
            setPatients(result.slice(0, 8))
          }
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setPatients([])
            toast.error(errorMessage(error, 'Recherche indisponible.'))
          }
        })
    }, 160)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, query])

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const visibleActions = actions.filter((action) => {
      if (!needle) {
        return true
      }
      return `${action.label} ${action.hint}`.toLowerCase().includes(needle)
    })
    const patientRows: Row[] = patients.map((patient) => ({
      key: `patient-${patient.id}`,
      kind: 'patient',
      patient,
    }))
    const actionRows: Row[] = visibleActions.map((action) => ({
      key: `action-${action.id}`,
      kind: 'action',
      action,
    }))
    return [...patientRows, ...actionRows]
  }, [patients, query])

  useEffect(() => {
    setActive(0)
  }, [query])

  const choose = (row: Row | undefined) => {
    if (!row) {
      return
    }
    switch (row.kind) {
      case 'patient':
        navigation.open({ page: 'patient', id: row.patient.id })
        break
      case 'action':
        if (row.action.intent) {
          navigation.open({ page: row.action.page }, row.action.intent)
        } else {
          navigation.open({ page: row.action.page })
        }
        break
      default: {
        const unreachable: never = row
        return unreachable
      }
    }
    onOpenChange(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/20" />
        <Dialog.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-card shadow-lg">
          <Dialog.Title className="sr-only">Recherche et actions rapides</Dialog.Title>
          <Dialog.Description className="sr-only">
            Rechercher un patient par nom ou téléphone, ou ouvrir une page du cabinet.
          </Dialog.Description>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 text-muted-foreground" />
            <Input
              value={query}
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setActive((current) => Math.min(current + 1, Math.max(rows.length - 1, 0)))
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  setActive((current) => Math.max(current - 1, 0))
                } else if (event.key === 'Enter') {
                  event.preventDefault()
                  choose(rows[active])
                }
              }}
              placeholder="Patient, téléphone, CIN, ou action…"
              className="h-12 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="max-h-80 overflow-auto p-2">
            {rows.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">Aucun résultat.</p>
            ) : (
              rows.map((row, index) => {
                const label = row.kind === 'patient' ? row.patient.fullName : row.action.label
                const hint =
                  row.kind === 'patient'
                    ? row.patient.cin
                      ? `${row.patient.cin} · ${row.patient.phone}`
                      : row.patient.phone
                    : row.action.hint
                return (
                  <button
                    key={row.key}
                    type="button"
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(row)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm',
                      index === active ? 'bg-accent text-accent-foreground' : 'hover:bg-muted',
                    )}
                  >
                    <span className="font-medium">{label}</span>
                    <span className="text-xs text-muted-foreground">{hint}</span>
                  </button>
                )
              })
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
