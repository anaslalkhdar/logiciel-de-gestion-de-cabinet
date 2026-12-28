import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { formatDate, todayDateOnly } from '@shared/dates'
import { paymentKindLabels, sessionLabel } from '@shared/labels'
import { cashDue, formatMad, signedAmount } from '@shared/money'
import type { PatientFile } from '@shared/types'
import type { PaymentInput, SessionProgramInput } from '@shared/validation'
import { paymentSchema, sessionProgramSchema } from '@shared/validation'
import { ClinicalPanel } from '@/components/clinical-panel'
import { Field } from '@/components/field'
import { PageHeader } from '@/components/page-header'
import { PaidBadge, SessionStatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { call, errorMessage } from '@/lib/call'
import { useNavigation } from '@/lib/navigation'
import { getCabinetApi } from '@/services/ipc'

export function PatientFilePage({ patientId }: { patientId: string }) {
  const { open, intent, clearIntent } = useNavigation()
  const [file, setFile] = useState<PatientFile | null>(null)
  const [programOpen, setProgramOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [busySessionId, setBusySessionId] = useState<string | null>(null)
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null)
  const programForm = useForm<SessionProgramInput>({
    resolver: zodResolver(sessionProgramSchema),
    defaultValues: {
      patientId,
      totalSessions: 10,
      pricePerSession: 150,
      startDate: todayDateOnly(),
    },
  })
  const paymentForm = useForm<PaymentInput>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      patientId,
      sessionId: '',
      amount: 150,
      paymentDate: todayDateOnly(),
      paymentMethod: 'CASH',
      notes: '',
    },
  })

  const load = async () => {
    setFile(await call(getCabinetApi().patients.get(patientId)))
  }

  useEffect(() => {
    let cancelled = false
    void call(getCabinetApi().patients.get(patientId))
      .then((result) => {
        if (!cancelled) {
          setFile(result)
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return
        }
        toast.error(errorMessage(error, 'Dossier introuvable.'))
        open({ page: 'patients' })
      })
    return () => {
      cancelled = true
    }
  }, [open, patientId])

  useEffect(() => {
    if (!file || file.patient.id !== patientId || intent !== 'collect-payment') {
      return
    }
    const billed = file.sessions
      .filter((session) => session.status !== 'CANCELLED')
      .reduce((sum, session) => sum + session.price, 0)
    const collected = file.payments.reduce(
      (sum, payment) => sum + signedAmount(payment.kind, payment.amount),
      0,
    )
    const due = cashDue(billed, collected)
    paymentForm.reset({
      patientId,
      sessionId: '',
      amount: due > 0 ? due : 1,
      paymentDate: todayDateOnly(),
      paymentMethod: 'CASH',
      notes: '',
    })
    setPaymentOpen(true)
    clearIntent()
  }, [clearIntent, file, intent, patientId, paymentForm])

  const saveProgram = programForm.handleSubmit(async (values) => {
    setPending(true)
    try {
      await call(getCabinetApi().sessions.createProgram({ ...values, patientId }))
      toast.success('Programme de séances créé.')
      setProgramOpen(false)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Création impossible.'))
    } finally {
      setPending(false)
    }
  })

  const savePayment = paymentForm.handleSubmit(async (values) => {
    setPending(true)
    try {
      await call(getCabinetApi().payments.create({ ...values, patientId, paymentMethod: 'CASH' }))
      toast.success('Paiement enregistré.')
      setPaymentOpen(false)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Paiement impossible.'))
    } finally {
      setPending(false)
    }
  })

  const markCompleted = async (sessionId: string, date: string | null, notes: string | null) => {
    setBusySessionId(sessionId)
    try {
      await call(
        getCabinetApi().sessions.update({
          id: sessionId,
          status: 'COMPLETED',
          date: date ?? todayDateOnly(),
          notes: notes ?? '',
        }),
      )
      toast.success('Séance marquée comme effectuée.')
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Mise à jour impossible.'))
    } finally {
      setBusySessionId(null)
    }
  }

  const removeSession = async () => {
    if (!sessionToDelete) {
      return
    }
    setBusySessionId(sessionToDelete)
    try {
      await call(getCabinetApi().sessions.delete(sessionToDelete))
      toast.success('Séance supprimée.')
      setSessionToDelete(null)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Suppression impossible.'))
    } finally {
      setBusySessionId(null)
    }
  }

  if (!file) {
    return <p className="text-sm text-muted-foreground">Chargement du dossier…</p>
  }

  const { patient, summary } = file
  const billableSessions = file.sessions.filter((session) => session.status !== 'CANCELLED')
  const completedSessions = billableSessions.filter((session) => session.status === 'COMPLETED')
  const scheduledSessions = billableSessions.filter((session) => session.status === 'SCHEDULED')
  const totalAmount = billableSessions.reduce((sum, session) => sum + session.price, 0)
  const paidAmount = completedSessions.reduce((sum, session) => sum + session.price, 0)
  const remainingAmount = scheduledSessions.reduce((sum, session) => sum + session.price, 0)
  const collectedCash = file.payments.reduce(
    (sum, payment) => sum + signedAmount(payment.kind, payment.amount),
    0,
  )
  const dueNow = cashDue(totalAmount, collectedCash)
  const amountDetail = (count: number, singular: string, plural: string) =>
    summary.pricePerSession === null
      ? `${count} ${count > 1 ? plural : singular}`
      : `${count} × ${formatMad(summary.pricePerSession)}`

  const openPayment = () => {
    paymentForm.reset({
      patientId,
      sessionId: '',
      amount: dueNow > 0 ? dueNow : 1,
      paymentDate: todayDateOnly(),
      paymentMethod: 'CASH',
      notes: '',
    })
    setPaymentOpen(true)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={patient.fullName}
        description={`Téléphone : ${patient.phone}${patient.cin ? ` · CIN : ${patient.cin}` : ''} · Naissance : ${formatDate(patient.dateOfBirth)}`}
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => open({ page: 'patients' })}>
              Retour
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                programForm.reset({
                  patientId,
                  totalSessions: 10,
                  pricePerSession: summary.pricePerSession ?? 150,
                  startDate: todayDateOnly(),
                })
                setProgramOpen(true)
              }}
            >
              Programme de séances
            </Button>
            <Button onClick={openPayment}>Enregistrer un paiement</Button>
          </div>
        }
      />

      <section className="grid gap-4 md:grid-cols-3">
        <Info label="Total séances" value={String(summary.totalSessions)} />
        <Info label="Séances effectuées" value={String(summary.completedSessions)} />
        <Info label="Séances restantes" value={String(summary.remainingSessions)} />
        <Info
          label="Prix / séance"
          value={
            summary.pricePerSession === null
              ? 'Plusieurs tarifs'
              : formatMad(summary.pricePerSession)
          }
        />
        <Info label="Total" value={formatMad(totalAmount)} />
        <Info
          label="Payé"
          value={formatMad(paidAmount)}
          detail={amountDetail(completedSessions.length, 'séance effectuée', 'séances effectuées')}
        />
        <Info
          label="Reste"
          value={formatMad(remainingAmount)}
          detail={amountDetail(scheduledSessions.length, 'séance restante', 'séances restantes')}
        />
      </section>

      <ClinicalPanel file={file} onChanged={load} />

      {patient.notes ? (
        <p className="rounded-xl border bg-card px-4 py-3 text-sm">{patient.notes}</p>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">Historique des séances</h2>
          <div className="overflow-hidden rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Séance</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {file.sessions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                      Aucune séance.
                    </td>
                  </tr>
                ) : (
                  file.sessions.map((session) => (
                    <tr key={session.id} className="border-t">
                      <td className="px-4 py-3">
                        {sessionLabel(session.sessionNumber, session.programTotal)}
                        <div className="text-xs text-muted-foreground">
                          {session.status === 'COMPLETED'
                            ? `${formatMad(session.price)} · payé ${formatMad(session.price)} · reste 0 DH`
                            : session.status === 'SCHEDULED'
                              ? `${formatMad(session.price)} · reste ${formatMad(session.price)}`
                              : formatMad(session.price)}
                        </div>
                      </td>
                      <td className="px-4 py-3">{formatDate(session.date)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <SessionStatusBadge status={session.status} />
                          <PaidBadge paid={session.paid} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          {session.status === 'SCHEDULED' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busySessionId === session.id}
                              onClick={() =>
                                void markCompleted(session.id, session.date, session.notes)
                              }
                            >
                              Effectuée
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busySessionId === session.id}
                            onClick={() => setSessionToDelete(session.id)}
                          >
                            Supprimer
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">Historique des paiements</h2>
          <div className="overflow-hidden rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Montant</th>
                  <th className="px-4 py-3 font-medium">Règlement</th>
                </tr>
              </thead>
              <tbody>
                {file.payments.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                      Aucun paiement.
                    </td>
                  </tr>
                ) : (
                  file.payments.map((payment) => (
                    <tr key={payment.id} className="border-t">
                      <td className="px-4 py-3">{formatDate(payment.paymentDate)}</td>
                      <td className="px-4 py-3 font-medium">
                        {formatMad(signedAmount(payment.kind, payment.amount))}
                      </td>
                      <td className="px-4 py-3">
                        {paymentKindLabels[payment.kind]}
                        {payment.sessionLabel ? (
                          <div className="text-xs text-muted-foreground">
                            {payment.sessionLabel}
                          </div>
                        ) : null}
                        {payment.notes ? (
                          <div className="text-xs text-muted-foreground">{payment.notes}</div>
                        ) : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <Modal
        open={programOpen}
        onOpenChange={setProgramOpen}
        title="Programme de séances"
        description={patient.fullName}
      >
        <form onSubmit={saveProgram} className="grid gap-4">
          <Field
            label="Nombre de séances"
            error={programForm.formState.errors.totalSessions?.message}
          >
            <Input
              type="number"
              min={1}
              {...programForm.register('totalSessions', { valueAsNumber: true })}
            />
          </Field>
          <Field label="Prix par séance (DH)" error={programForm.formState.errors.pricePerSession?.message}>
            <Input
              type="number"
              min={1}
              {...programForm.register('pricePerSession', { valueAsNumber: true })}
            />
          </Field>
          <Field label="Date de la première séance" error={programForm.formState.errors.startDate?.message}>
            <Input type="date" {...programForm.register('startDate')} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setProgramOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={paymentOpen} onOpenChange={setPaymentOpen} title="Enregistrer un paiement">
        <form onSubmit={savePayment} className="grid gap-4">
          <input type="hidden" value="CASH" {...paymentForm.register('paymentMethod')} />
          <Field label="Séance" error={paymentForm.formState.errors.sessionId?.message}>
            <Select
              {...paymentForm.register('sessionId', {
                onChange: (event) => {
                  const selected = file.sessions.find(
                    (session) => session.id === event.target.value,
                  )
                  if (selected && selected.price > 0) {
                    paymentForm.setValue('amount', selected.price)
                  }
                },
              })}
            >
              <option value="">Paiement global</option>
              {file.sessions
                .filter((session) => session.status !== 'CANCELLED')
                .map((session) => (
                  <option key={session.id} value={session.id}>
                    {sessionLabel(session.sessionNumber, session.programTotal)} —{' '}
                    {formatMad(session.price)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Montant encaissé (DH)" error={paymentForm.formState.errors.amount?.message}>
            <Input
              type="number"
              min={1}
              {...paymentForm.register('amount', { valueAsNumber: true })}
            />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <p>
              {totalAmount <= 0
                ? 'Aucune séance pour l’instant. Vous pouvez noter un acompte.'
                : dueNow <= 0
                  ? 'Les séances sont déjà couvertes. Un montant en plus sera refusé.'
                  : `Reste à encaisser : ${formatMad(dueNow)}.`}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={dueNow <= 0}
              onClick={() => paymentForm.setValue('amount', dueNow)}
            >
              Payer tout
            </Button>
          </div>
          <Field label="Date" error={paymentForm.formState.errors.paymentDate?.message}>
            <Input type="date" {...paymentForm.register('paymentDate')} />
          </Field>
          <Field label="Note (facultatif)" error={paymentForm.formState.errors.notes?.message}>
            <Textarea {...paymentForm.register('notes')} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPaymentOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={sessionToDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSessionToDelete(null)
          }
        }}
        title="Supprimer cette séance"
        description="Seul cet enregistrement sera retiré. Les autres séances du patient restent en place."
        confirmLabel="Supprimer"
        destructive
        pending={busySessionId !== null}
        onConfirm={() => void removeSession()}
      />
    </div>
  )
}

function Info({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
      {detail ? <p className="mt-1 text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  )
}
