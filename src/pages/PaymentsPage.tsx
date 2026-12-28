import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { formatDate, parseDateOnly, startOfMonthDateOnly, toDateOnly, todayDateOnly } from '@shared/dates'
import { paymentKindLabels, sessionLabel } from '@shared/labels'
import { formatMad, signedAmount } from '@shared/money'
import type { DossierStatus, PatientDto, PaymentDto, SessionDto } from '@shared/types'
import type { PaymentInput } from '@shared/validation'
import { paymentSchema } from '@shared/validation'
import { Field } from '@/components/field'
import { PageHeader } from '@/components/page-header'
import { usePrintDocument } from '@/components/print-document'
import { DossierStatusBadge } from '@/components/status-badge'
import { StatCard } from '@/components/stat-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { call, errorMessage } from '@/lib/call'
import { downloadCsv } from '@/lib/csv'
import { buildLedgers, matchesPerson, refundLeft, type PatientLedger } from '@/lib/ledger'
import { useNavigation } from '@/lib/navigation'
import { buildReceipt } from '@/lib/receipt'
import { getCabinetApi } from '@/services/ipc'

type PeriodPreset = 'today' | 'week' | 'month' | 'custom'
type StatusFilter = 'ALL' | DossierStatus

const periodLabels: Record<PeriodPreset, string> = {
  today: "Aujourd'hui",
  week: 'Cette semaine',
  month: 'Ce mois',
  custom: 'Personnalisé',
}

function periodBounds(preset: PeriodPreset, customFrom: string, customTo: string): { from: string; to: string } {
  const today = todayDateOnly()
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'week': {
      const monday = parseDateOnly(today)
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
      const sunday = new Date(monday)
      sunday.setDate(monday.getDate() + 6)
      return { from: toDateOnly(monday) ?? today, to: toDateOnly(sunday) ?? today }
    }
    case 'month':
      return { from: startOfMonthDateOnly(), to: today }
    case 'custom':
      return { from: customFrom, to: customTo }
    default: {
      const exhaustive: never = preset
      return exhaustive
    }
  }
}

function eventTitle(action: string): string {
  switch (action) {
    case 'CREATED':
      return 'Enregistré'
    case 'CORRECTED':
      return 'Corrigé'
    case 'REFUNDED':
      return 'Remboursé'
    default:
      return 'Historique'
  }
}

function formatWhen(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

export function PaymentsPage() {
  const { open } = useNavigation()
  const printDocument = usePrintDocument()
  const [payments, setPayments] = useState<PaymentDto[]>([])
  const [patients, setPatients] = useState<PatientDto[]>([])
  const [sessions, setSessions] = useState<SessionDto[]>([])
  const [preset, setPreset] = useState<PeriodPreset>('month')
  const [customFrom, setCustomFrom] = useState(startOfMonthDateOnly())
  const [customTo, setCustomTo] = useState(todayDateOnly())
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PaymentDto | null>(null)
  const [refundTarget, setRefundTarget] = useState<PaymentDto | null>(null)
  const [refundAmount, setRefundAmount] = useState(1)
  const [refundDate, setRefundDate] = useState(todayDateOnly())
  const [refundReason, setRefundReason] = useState('')
  const [historyId, setHistoryId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const form = useForm<PaymentInput>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      patientId: '',
      sessionId: '',
      amount: 1,
      paymentDate: todayDateOnly(),
      paymentMethod: 'CASH',
      notes: '',
    },
  })
  const patientId = form.watch('patientId')

  const load = async () => {
    const [nextPayments, nextPatients, nextSessions] = await Promise.all([
      call(getCabinetApi().payments.list()),
      call(getCabinetApi().patients.list('')),
      call(getCabinetApi().sessions.list({ query: '', status: 'ALL', patientId: '' })),
    ])
    setPayments(nextPayments)
    setPatients(nextPatients)
    setSessions(nextSessions)
  }

  useEffect(() => {
    void load().catch((error: unknown) =>
      toast.error(errorMessage(error, 'Impossible de charger les paiements.')),
    )
  }, [])

  const ledgers = useMemo(
    () => buildLedgers(patients, sessions, payments),
    [patients, sessions, payments],
  )
  const ledgerById = useMemo(
    () => new Map(ledgers.map((ledger) => [ledger.patientId, ledger])),
    [ledgers],
  )
  const bounds = periodBounds(preset, customFrom, customTo)
  const rangeInvalid = bounds.from > bounds.to

  const roomFor = (id: string, ignore: PaymentDto | null): number => {
    const ledger = ledgerById.get(id)
    if (!ledger || ledger.billed <= 0) {
      return 0
    }
    if (!ignore || ignore.patientId !== id) {
      return ledger.due
    }
    const without = ledger.collected - signedAmount(ignore.kind, ignore.amount)
    return Math.max(0, ledger.billed - without)
  }

  const periodPayments = rangeInvalid
    ? []
    : payments.filter(
        (payment) => payment.paymentDate >= bounds.from && payment.paymentDate <= bounds.to,
      )
  const visiblePayments = periodPayments.filter((payment) => {
    if (!matchesPerson(payment.patientName, payment.phone, query)) {
      return false
    }
    if (statusFilter !== 'ALL' && ledgerById.get(payment.patientId)?.status !== statusFilter) {
      return false
    }
    return true
  })
  const collected = periodPayments.reduce(
    (sum, payment) => sum + signedAmount(payment.kind, payment.amount),
    0,
  )
  const refunds = periodPayments
    .filter((payment) => payment.kind === 'REFUND')
    .reduce((sum, payment) => sum + payment.amount, 0)
  const partialDue = ledgers
    .filter((ledger) => ledger.status === 'PARTIAL')
    .reduce((sum, ledger) => sum + ledger.due, 0)
  const unpaidDue = ledgers
    .filter((ledger) => ledger.status === 'UNPAID')
    .reduce((sum, ledger) => sum + ledger.due, 0)
  const partialCount = ledgers.filter((ledger) => ledger.status === 'PARTIAL').length
  const unpaidCount = ledgers.filter((ledger) => ledger.status === 'UNPAID').length
  const visibleDossiers = ledgers.filter(
    (ledger) =>
      ledger.status !== null &&
      (statusFilter === 'ALL' || ledger.status === statusFilter) &&
      matchesPerson(ledger.name, ledger.phone, query),
  )

  const patientSessions = sessions.filter(
    (session) => session.patientId === patientId && session.status !== 'CANCELLED',
  )
  const selectedLedger = ledgerById.get(patientId)
  const selectedRoom = roomFor(patientId, editing)
  const editingRefund = editing?.kind === 'REFUND'

  const openCreate = () => {
    const first = patients[0]
    const due = first ? roomFor(first.id, null) : 0
    setEditing(null)
    form.reset({
      patientId: first?.id ?? '',
      sessionId: '',
      amount: due > 0 ? due : 1,
      paymentDate: todayDateOnly(),
      paymentMethod: 'CASH',
      notes: '',
    })
    setFormOpen(true)
  }

  const openEdit = (payment: PaymentDto) => {
    setEditing(payment)
    form.reset({
      patientId: payment.patientId,
      sessionId: payment.sessionId ?? '',
      amount: payment.amount,
      paymentDate: payment.paymentDate,
      paymentMethod: 'CASH',
      notes: payment.notes ?? '',
    })
    setFormOpen(true)
  }

  const save = form.handleSubmit(async (values) => {
    setPending(true)
    try {
      if (editing) {
        await call(
          getCabinetApi().payments.update({
            ...values,
            id: editing.id,
            patientId: editing.patientId,
            paymentMethod: 'CASH',
          }),
        )
        toast.success('Paiement corrigé. La modification est notée dans l’historique.')
      } else {
        await call(getCabinetApi().payments.create({ ...values, paymentMethod: 'CASH' }))
        toast.success('Paiement enregistré.')
      }
      setFormOpen(false)
      setEditing(null)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Enregistrement impossible.'))
    } finally {
      setPending(false)
    }
  })

  const saveRefund = async () => {
    if (!refundTarget) {
      return
    }
    const reason = refundReason.trim()
    if (!reason) {
      toast.error('Indiquez pourquoi ce montant est rendu.')
      return
    }
    setPending(true)
    try {
      await call(
        getCabinetApi().payments.refund({
          id: refundTarget.id,
          amount: refundAmount,
          paymentDate: refundDate,
          reason,
        }),
      )
      toast.success('Remboursement enregistré. L’encaissement d’origine reste visible.')
      setRefundTarget(null)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Remboursement impossible.'))
    } finally {
      setPending(false)
    }
  }

  const printReceipt = async (payment: PaymentDto) => {
    const ledger = ledgerById.get(payment.patientId)
    try {
      const clinic = await call(getCabinetApi().clinical.getClinic())
      printDocument(
        buildReceipt({
          clinic,
          patientName: payment.patientName,
          payment,
          billed: ledger?.billed ?? 0,
          collected: ledger?.collected ?? 0,
        }),
      )
    } catch (error) {
      toast.error(errorMessage(error, 'Impression impossible.'))
    }
  }

  const exportCsv = () => {
    const rows = [
      ['Date', 'Patient', 'Téléphone', 'Type', 'Séance', 'Montant (DH)', 'Note'],
      ...visiblePayments.map((payment) => [
        payment.paymentDate,
        payment.patientName,
        payment.phone,
        paymentKindLabels[payment.kind],
        payment.sessionLabel ?? 'Global',
        String(signedAmount(payment.kind, payment.amount)),
        payment.notes ?? '',
      ]),
    ]
    downloadCsv(`paiements-${bounds.from}-${bounds.to}.csv`, rows)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Paiements"
        description="Encaissements, tranches et remboursements. Une correction ou un remboursement reste dans l’historique."
        action={
          <div className="flex flex-wrap gap-2" data-print-hide>
            <Button variant="outline" onClick={() => window.print()} disabled={visiblePayments.length === 0}>
              Imprimer
            </Button>
            <Button variant="outline" onClick={exportCsv} disabled={visiblePayments.length === 0}>
              Exporter CSV
            </Button>
            <Button onClick={openCreate} disabled={patients.length === 0}>
              Encaisser
            </Button>
          </div>
        }
      />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total encaissé"
          value={formatMad(collected)}
          hint={`Du ${formatDate(bounds.from)} au ${formatDate(bounds.to)}. Les remboursements sont déjà déduits.`}
        />
        <StatCard
          label="En attente"
          value={formatMad(unpaidDue)}
          hint={
            unpaidCount === 0
              ? 'Aucun dossier sans versement.'
              : `${unpaidCount} dossier${unpaidCount > 1 ? 's' : ''}. Séances pas encore encaissées, y compris celles à venir.`
          }
        />
        <StatCard
          label="Paiements partiels"
          value={formatMad(partialDue)}
          hint={
            partialCount === 0
              ? 'Aucun dossier commencé et encore ouvert.'
              : `${partialCount} dossier${partialCount > 1 ? 's' : ''} déjà commencé${partialCount > 1 ? 's' : ''}, pas encore soldé${partialCount > 1 ? 's' : ''}.`
          }
        />
        <StatCard
          label="Remboursements"
          value={formatMad(refunds)}
          hint="Montants rendus sur la période affichée."
        />
      </section>

      <section className="flex flex-col gap-3" data-print-hide>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(periodLabels) as PeriodPreset[]).map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={preset === item ? 'default' : 'outline'}
              onClick={() => setPreset(item)}
            >
              {periodLabels[item]}
            </Button>
          ))}
        </div>
        {preset === 'custom' ? (
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">
              Du
              <Input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              Au
              <Input type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
            </label>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Input
            className="max-w-xs"
            value={query}
            placeholder="Nom ou téléphone"
            onChange={(event) => setQuery(event.target.value)}
          />
          <Select
            className="max-w-40"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="ALL">Tous</option>
            <option value="PAID">Payé</option>
            <option value="PARTIAL">Partiel</option>
            <option value="UNPAID">Impayé</option>
          </Select>
        </div>
        {rangeInvalid ? (
          <p className="text-sm text-destructive">La date de fin est avant la date de début.</p>
        ) : null}
      </section>

      {statusFilter !== 'ALL' ? (
        <DossierTable
          title={statusFilter === 'UNPAID' ? 'Dossiers impayés' : statusFilter === 'PARTIAL' ? 'Dossiers partiels' : 'Dossiers payés'}
          rows={visibleDossiers}
          onOpen={(id) => open({ page: 'patient', id })}
        />
      ) : null}

      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Patient</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Séance</th>
              <th className="px-4 py-3 font-medium">Montant</th>
              <th className="px-4 py-3 font-medium">Situation</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {visiblePayments.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  {payments.length === 0
                    ? 'Aucun paiement enregistré. Le bouton Encaisser ajoute le premier versement.'
                    : 'Aucun paiement pour ces filtres. Élargissez la période ou effacez la recherche.'}
                </td>
              </tr>
            ) : (
              visiblePayments.map((payment) => {
                const ledger = ledgerById.get(payment.patientId)
                const left = refundLeft(payment, payments)
                const openHistory = historyId === payment.id
                return (
                  <tr key={payment.id} className="border-t align-top">
                    <td className="px-4 py-3">{formatDate(payment.paymentDate)}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        onClick={() => open({ page: 'patient', id: payment.patientId })}
                      >
                        {payment.patientName}
                      </button>
                      <div className="text-xs text-muted-foreground">{payment.phone}</div>
                    </td>
                    <td className="px-4 py-3">{paymentKindLabels[payment.kind]}</td>
                    <td className="px-4 py-3">
                      {payment.sessionLabel ?? 'Global'}
                      {payment.notes ? (
                        <div className="text-xs text-muted-foreground">{payment.notes}</div>
                      ) : null}
                      {openHistory ? (
                        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                          {payment.events.length === 0 ? (
                            <li>Aucun mouvement noté avant cette mise à jour.</li>
                          ) : (
                            payment.events.map((event) => (
                              <li key={event.id}>
                                {formatWhen(event.createdAt)} · {eventTitle(event.action)} · {event.detail}
                              </li>
                            ))
                          )}
                        </ul>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {formatMad(signedAmount(payment.kind, payment.amount))}
                    </td>
                    <td className="px-4 py-3">
                      {ledger?.status ? <DossierStatusBadge status={ledger.status} /> : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => void printReceipt(payment)}>
                          Reçu
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => openEdit(payment)}>
                          Corriger
                        </Button>
                        {payment.kind === 'PAYMENT' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={left <= 0}
                            onClick={() => {
                              setRefundTarget(payment)
                              setRefundAmount(left)
                              setRefundDate(todayDateOnly())
                              setRefundReason('')
                            }}
                          >
                            {left <= 0 ? 'Remboursé' : 'Rembourser'}
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setHistoryId(openHistory ? null : payment.id)}
                        >
                          Historique
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={formOpen}
        onOpenChange={(isOpen) => {
          setFormOpen(isOpen)
          if (!isOpen) {
            setEditing(null)
          }
        }}
        title={editing ? 'Corriger le paiement' : 'Encaisser'}
        description={editing ? 'La ligne reste en place. L’historique indique ce qui change.' : undefined}
      >
        <form onSubmit={save} className="grid gap-4">
          <input type="hidden" value="CASH" {...form.register('paymentMethod')} />
          <Field label="Patient" error={form.formState.errors.patientId?.message}>
            <Select
              disabled={editing !== null}
              {...form.register('patientId', {
                onChange: (event) => {
                  if (editing) {
                    return
                  }
                  const due = roomFor(event.target.value, null)
                  if (due > 0) {
                    form.setValue('amount', due)
                  }
                },
              })}
            >
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.fullName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Séance, si le versement la concerne" error={form.formState.errors.sessionId?.message}>
            <Select {...form.register('sessionId')}>
              <option value="">Paiement global</option>
              {patientSessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {sessionLabel(session.sessionNumber, session.programTotal)} — {formatMad(session.price)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={editingRefund ? 'Montant remboursé (DH)' : 'Montant encaissé (DH)'}
            error={form.formState.errors.amount?.message}
          >
            <Input type="number" min={1} {...form.register('amount', { valueAsNumber: true })} />
          </Field>
          {editingRefund ? (
            <p className="text-sm text-muted-foreground">
              Ce montant est rendu au patient. Il diminue le total encaissé.
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <p>
                {selectedLedger && selectedLedger.billed <= 0
                  ? 'Aucune séance pour l’instant. Vous pouvez noter un acompte.'
                  : selectedRoom <= 0
                    ? 'Ce dossier est déjà soldé. Un montant en plus sera refusé.'
                    : `Reste à encaisser : ${formatMad(selectedRoom)}.`}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={selectedRoom <= 0}
                onClick={() => form.setValue('amount', selectedRoom)}
              >
                Payer tout
              </Button>
            </div>
          )}
          <Field label="Date" error={form.formState.errors.paymentDate?.message}>
            <Input type="date" {...form.register('paymentDate')} />
          </Field>
          <Field label="Note (facultatif)" error={form.formState.errors.notes?.message}>
            <Textarea {...form.register('notes')} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              {editing ? 'Enregistrer la correction' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={refundTarget !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setRefundTarget(null)
          }
        }}
        title="Rembourser"
        description={
          refundTarget
            ? `${refundTarget.patientName} · encaissement du ${formatDate(refundTarget.paymentDate)} · ${formatMad(refundTarget.amount)}`
            : undefined
        }
      >
        <div className="grid gap-4">
          <Field label="Montant rendu (DH)">
            <Input
              type="number"
              min={1}
              max={refundTarget ? refundLeft(refundTarget, payments) : undefined}
              value={refundAmount}
              onChange={(event) => setRefundAmount(Number(event.target.value))}
            />
          </Field>
          <p className="text-sm text-muted-foreground">
            Maximum sur cet encaissement : {refundTarget ? formatMad(refundLeft(refundTarget, payments)) : '—'}.
            L’encaissement d’origine reste dans la liste.
          </p>
          <Field label="Date">
            <Input type="date" value={refundDate} onChange={(event) => setRefundDate(event.target.value)} />
          </Field>
          <Field label="Motif">
            <Textarea
              value={refundReason}
              placeholder="Exemple : séance annulée, trop-perçu, erreur de caisse"
              onChange={(event) => setRefundReason(event.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRefundTarget(null)}>
              Annuler
            </Button>
            <Button type="button" disabled={pending} onClick={() => void saveRefund()}>
              Enregistrer le remboursement
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

function DossierTable({
  title,
  rows,
  onOpen,
}: {
  title: string
  rows: PatientLedger[]
  onOpen: (patientId: string) => void
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">{title}</h2>
      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Patient</th>
              <th className="px-4 py-3 font-medium">Téléphone</th>
              <th className="px-4 py-3 font-medium">Facturé</th>
              <th className="px-4 py-3 font-medium">Encaissé</th>
              <th className="px-4 py-3 font-medium">Reste</th>
              <th className="px-4 py-3 font-medium">Situation</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  Aucun dossier dans cette situation.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.patientId} className="border-t">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      className="font-medium text-primary hover:underline"
                      onClick={() => onOpen(row.patientId)}
                    >
                      {row.name}
                    </button>
                  </td>
                  <td className="px-4 py-3">{row.phone}</td>
                  <td className="px-4 py-3">{formatMad(row.billed)}</td>
                  <td className="px-4 py-3">{formatMad(row.collected)}</td>
                  <td className="px-4 py-3">{formatMad(row.due)}</td>
                  <td className="px-4 py-3">
                    {row.status ? <DossierStatusBadge status={row.status} /> : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
