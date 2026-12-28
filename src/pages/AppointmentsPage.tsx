import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { formatDate, toDateOnly, todayDateOnly } from '@shared/dates'
import type { AppointmentDto, AppointmentStatus, PatientDto } from '@shared/types'
import type { AppointmentInput } from '@shared/validation'
import { appointmentSchema } from '@shared/validation'
import { Field } from '@/components/field'
import { PageHeader } from '@/components/page-header'
import { AppointmentStatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { call, errorMessage } from '@/lib/call'
import { cn } from '@/lib/utils'
import { useNavigation } from '@/lib/navigation'
import { getCabinetApi } from '@/services/ipc'

const weekDays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

function queueRank(status: AppointmentStatus): number {
  switch (status) {
    case 'IN_CONSULTATION':
      return 0
    case 'WAITING':
      return 1
    case 'SCHEDULED':
      return 2
    case 'COMPLETED':
      return 3
    case 'NO_SHOW':
      return 4
    case 'CANCELLED':
      return 5
    default: {
      const unreachable: never = status
      return unreachable
    }
  }
}

function monthDays(cursor: Date): string[] {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(cursor.getFullYear(), cursor.getMonth(), 1 - offset)
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start)
    day.setDate(start.getDate() + index)
    return toDateOnly(day) ?? todayDateOnly()
  })
}

export function AppointmentsPage() {
  const { open, intent, clearIntent } = useNavigation()
  const [cursor, setCursor] = useState(() => new Date())
  const [selected, setSelected] = useState(todayDateOnly())
  const [appointments, setAppointments] = useState<AppointmentDto[]>([])
  const [patients, setPatients] = useState<PatientDto[]>([])
  const [editing, setEditing] = useState<AppointmentDto | null>(null)
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState(false)
  const days = useMemo(() => monthDays(cursor), [cursor])
  const form = useForm<AppointmentInput>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: {
      patientId: '',
      date: selected,
      startTime: '09:00',
      endTime: '09:30',
      notes: '',
    },
  })

  const load = async () => {
    const [nextAppointments, nextPatients] = await Promise.all([
      call(getCabinetApi().appointments.list({ from: days[0], to: days[days.length - 1] })),
      call(getCabinetApi().patients.list('')),
    ])
    setAppointments(nextAppointments)
    setPatients(nextPatients)
  }

  useEffect(() => {
    let cancelled = false
    const from = days[0]
    const to = days[days.length - 1]
    void Promise.all([
      call(getCabinetApi().appointments.list({ from, to })),
      call(getCabinetApi().patients.list('')),
    ])
      .then(([nextAppointments, nextPatients]) => {
        if (cancelled) {
          return
        }
        setAppointments(nextAppointments)
        setPatients(nextPatients)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error(errorMessage(error, 'Impossible de charger les rendez-vous.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [days])

  const openCreate = () => {
    form.reset({
      patientId: patients[0]?.id ?? '',
      date: selected,
      startTime: '09:00',
      endTime: '09:30',
      notes: '',
    })
    setCreating(true)
  }

  useEffect(() => {
    if (intent !== 'create-appointment') {
      return
    }
    openCreate()
    clearIntent()
  }, [intent, clearIntent])

  const openEdit = (appointment: AppointmentDto) => {
    form.reset({
      patientId: appointment.patientId,
      date: appointment.date,
      startTime: appointment.startTime,
      endTime: appointment.endTime,
      notes: appointment.notes ?? '',
    })
    setEditing(appointment)
  }

  const save = form.handleSubmit(async (values) => {
    setPending(true)
    try {
      if (editing) {
        await call(
          getCabinetApi().appointments.update({
            ...values,
            id: editing.id,
            status: editing.status,
          }),
        )
        toast.success('Rendez-vous modifié.')
      } else {
        await call(getCabinetApi().appointments.create(values))
        toast.success('Rendez-vous ajouté.')
      }
      setCreating(false)
      setEditing(null)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Enregistrement impossible.'))
    } finally {
      setPending(false)
    }
  })

  const setStatus = async (appointment: AppointmentDto, status: AppointmentStatus) => {
    try {
      await call(
        getCabinetApi().appointments.update({
          id: appointment.id,
          patientId: appointment.patientId,
          date: appointment.date,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          notes: appointment.notes ?? '',
          status,
        }),
      )
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Mise à jour impossible.'))
    }
  }

  const monthName = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    cursor,
  )
  const callNext = async () => {
    try {
      const next = await call(getCabinetApi().appointments.callNext(selected))
      if (!next) {
        toast.error('Aucun patient en attente pour cette date.')
        return
      }
      toast.success(`${next.patientName} est appelé.`)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Appel impossible.'))
    }
  }

  const selectedAppointments = appointments
    .filter((appointment) => appointment.date === selected)
    .sort((left, right) => {
      const rank = queueRank(left.status) - queueRank(right.status)
      if (rank !== 0) {
        return rank
      }
      return left.startTime.localeCompare(right.startTime)
    })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Agenda"
        description="Salle d'attente du jour et calendrier."
        action={
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => void callNext()}
            >
              Appeler le suivant
            </Button>
            <Button onClick={openCreate} disabled={patients.length === 0}>
              Ajouter un rendez-vous
            </Button>
          </div>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-4 flex items-center justify-between">
            <Button
              variant="outline"
              size="icon"
              aria-label="Mois précédent"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            >
              <ChevronLeft />
            </Button>
            <p className="font-semibold capitalize">{monthName}</p>
            <Button
              variant="outline"
              size="icon"
              aria-label="Mois suivant"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
            {weekDays.map((day) => (
              <div key={day} className="py-2">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((day) => {
              const inMonth = day.slice(5, 7) === String(cursor.getMonth() + 1).padStart(2, '0')
              const count = appointments.filter(
                (appointment) => appointment.date === day && appointment.status !== 'CANCELLED',
              ).length
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelected(day)}
                  className={cn(
                    'min-h-16 rounded-lg border px-2 py-1 text-left text-sm',
                    selected === day ? 'border-primary bg-primary/10' : 'bg-background',
                    inMonth ? '' : 'text-muted-foreground',
                  )}
                >
                  <span>{Number(day.slice(8, 10))}</span>
                  {count > 0 ? (
                    <span className="mt-2 block text-xs text-primary">{count} rdv</span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">{formatDate(selected)}</h2>
          {selectedAppointments.length === 0 ? (
            <p className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              Aucun rendez-vous.
            </p>
          ) : (
            selectedAppointments.map((appointment) => (
              <article key={appointment.id} className="rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      className="font-medium text-primary hover:underline"
                      onClick={() => open({ page: 'patient', id: appointment.patientId })}
                    >
                      {appointment.patientName}
                    </button>
                    <p className="text-sm text-muted-foreground">
                      {appointment.startTime} – {appointment.endTime} · {appointment.phone}
                    </p>
                    {appointment.waitMinutes !== null ? (
                      <p className="mt-1 text-sm">Attente : {appointment.waitMinutes} min</p>
                    ) : null}
                    {appointment.notes ? <p className="mt-2 text-sm">{appointment.notes}</p> : null}
                  </div>
                  <AppointmentStatusBadge status={appointment.status} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => open({ page: 'patient', id: appointment.patientId }, 'collect-payment')}
                  >
                    Encaisser
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEdit(appointment)}>
                    Modifier
                  </Button>
                  {appointment.status === 'SCHEDULED' ? (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(appointment, 'WAITING')}>
                      Arrivé
                    </Button>
                  ) : null}
                  {appointment.status === 'WAITING' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void setStatus(appointment, 'IN_CONSULTATION')}
                    >
                      En séance
                    </Button>
                  ) : null}
                  {appointment.status === 'SCHEDULED' || appointment.status === 'WAITING' ? (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(appointment, 'NO_SHOW')}>
                      Absent
                    </Button>
                  ) : null}
                  {appointment.status !== 'COMPLETED' &&
                  appointment.status !== 'CANCELLED' &&
                  appointment.status !== 'NO_SHOW' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void setStatus(appointment, 'COMPLETED')}
                    >
                      Terminé
                    </Button>
                  ) : null}
                  {appointment.status !== 'CANCELLED' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void setStatus(appointment, 'CANCELLED')}
                    >
                      Annuler
                    </Button>
                  ) : null}
                </div>
              </article>
            ))
          )}
        </section>
      </div>

      <Modal
        open={creating || editing !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setCreating(false)
            setEditing(null)
          }
        }}
        title={editing ? 'Modifier le rendez-vous' : 'Ajouter un rendez-vous'}
      >
        <form onSubmit={save} className="grid gap-4">
          <Field label="Patient" error={form.formState.errors.patientId?.message}>
            <Select {...form.register('patientId')}>
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.fullName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date" error={form.formState.errors.date?.message}>
            <Input type="date" {...form.register('date')} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Début" error={form.formState.errors.startTime?.message}>
              <Input type="time" {...form.register('startTime')} />
            </Field>
            <Field label="Fin" error={form.formState.errors.endTime?.message}>
              <Input type="time" {...form.register('endTime')} />
            </Field>
          </div>
          <Field label="Notes" error={form.formState.errors.notes?.message}>
            <Textarea {...form.register('notes')} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCreating(false)
                setEditing(null)
              }}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={pending || patients.length === 0}>
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
