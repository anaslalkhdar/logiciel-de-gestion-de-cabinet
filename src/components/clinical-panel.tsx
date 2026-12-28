import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { bodyMassIndex, prescriptionPresets } from '@shared/clinical'
import { ageYears, formatDate, todayDateOnly } from '@shared/dates'
import { certificateKindLabels, paymentKindLabels } from '@shared/labels'
import { formatMad, signedAmount } from '@shared/money'
import type { CertificateKind, PatientFile, PaymentDto } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { call, errorMessage } from '@/lib/call'
import { buildReceipt } from '@/lib/receipt'
import { usePrintDocument } from '@/components/print-document'
import { getCabinetApi } from '@/services/ipc'

interface LineDraft {
  medication: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
}

const emptyLine: LineDraft = {
  medication: '',
  dosage: '',
  frequency: '',
  duration: '',
  instructions: '',
}

export function ClinicalPanel({
  file,
  onChanged,
}: {
  file: PatientFile
  onChanged: () => Promise<void>
}) {
  const printDocument = usePrintDocument()
  const { patient } = file
  const [pending, setPending] = useState(false)
  const [editingSafety, setEditingSafety] = useState(false)
  const [safety, setSafety] = useState({
    bloodType: patient.bloodType ?? '',
    allergies: patient.allergies ?? '',
    chronicConditions: patient.chronicConditions ?? '',
    medications: patient.medications ?? '',
  })
  const [vital, setVital] = useState({
    systolic: '',
    diastolic: '',
    heartRate: '',
    weightKg: '',
    heightCm: '',
    temperature: '',
    spo2: '',
  })
  const [consultedAt, setConsultedAt] = useState(todayDateOnly())
  const [reason, setReason] = useState('')
  const [anamnesis, setAnamnesis] = useState('')
  const [diagnosis, setDiagnosis] = useState('')
  const [consultNotes, setConsultNotes] = useState('')
  const [lines, setLines] = useState<LineDraft[]>([{ ...emptyLine }])
  const [certificateKind, setCertificateKind] = useState<CertificateKind>('REST')
  const [certificateBody, setCertificateBody] = useState('')
  const [certificateDate, setCertificateDate] = useState(todayDateOnly())

  useEffect(() => {
    setSafety({
      bloodType: patient.bloodType ?? '',
      allergies: patient.allergies ?? '',
      chronicConditions: patient.chronicConditions ?? '',
      medications: patient.medications ?? '',
    })
  }, [patient.id, patient.bloodType, patient.allergies, patient.chronicConditions, patient.medications])

  const age = ageYears(patient.dateOfBirth)
  const remaining = file.sessions
    .filter((session) => session.status === 'SCHEDULED')
    .reduce((sum, session) => sum + session.price, 0)
  const lastVisit = [...file.sessions]
    .filter((session) => session.date)
    .sort((left, right) => (right.date ?? '').localeCompare(left.date ?? ''))[0]
  const latestVital = file.vitals[0]
  const previousWeight = file.vitals.slice(1).find((item) => item.weightKg !== null)?.weightKg ?? null

  const run = async (action: () => Promise<void>, success: string) => {
    setPending(true)
    try {
      await action()
      toast.success(success)
      await onChanged()
    } catch (error) {
      toast.error(errorMessage(error, 'Enregistrement impossible.'))
    } finally {
      setPending(false)
    }
  }

  const saveSafety = () =>
    run(async () => {
      await call(
        getCabinetApi().patients.update({
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          phone: patient.phone,
          cin: patient.cin ?? '',
          dateOfBirth: patient.dateOfBirth ?? '',
          address: patient.address ?? '',
          notes: patient.notes ?? '',
          ...safety,
        }),
      )
      setEditingSafety(false)
    }, 'Dossier clinique enregistré.')

  const saveVital = () =>
    run(async () => {
      await call(getCabinetApi().clinical.addVital({ patientId: patient.id, ...vital }))
      setVital({
        systolic: '',
        diastolic: '',
        heartRate: '',
        weightKg: '',
        heightCm: '',
        temperature: '',
        spo2: '',
      })
    }, 'Constantes enregistrées.')

  const saveConsultation = () =>
    run(async () => {
      await call(
        getCabinetApi().clinical.saveConsultation({
          patientId: patient.id,
          consultedAt,
          reason,
          anamnesis,
          diagnosis,
          notes: consultNotes,
          lines,
        }),
      )
      setReason('')
      setAnamnesis('')
      setDiagnosis('')
      setConsultNotes('')
      setLines([{ ...emptyLine }])
    }, 'Consultation enregistrée.')

  const saveCertificate = () =>
    run(async () => {
      await call(
        getCabinetApi().clinical.saveCertificate({
          patientId: patient.id,
          kind: certificateKind,
          body: certificateBody,
          issuedAt: certificateDate,
        }),
      )
      setCertificateBody('')
    }, 'Document enregistré.')

  const clinicOrFail = async () => call(getCabinetApi().clinical.getClinic())

  const printReceipt = async (payment: PaymentDto) => {
    const billed = file.sessions
      .filter((session) => session.status !== 'CANCELLED')
      .reduce((sum, session) => sum + session.price, 0)
    const collected = file.payments.reduce(
      (sum, item) => sum + signedAmount(item.kind, item.amount),
      0,
    )
    try {
      const clinic = await clinicOrFail()
      printDocument(
        buildReceipt({
          clinic,
          patientName: patient.fullName,
          payment,
          billed,
          collected,
        }),
      )
    } catch (error) {
      toast.error(errorMessage(error, 'Impression impossible.'))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">
              {age !== null ? `${age} ans` : 'Âge non renseigné'}
              {patient.bloodType ? ` · Groupe ${patient.bloodType}` : ''}
              {lastVisit?.date ? ` · Dernière séance ${formatDate(lastVisit.date)}` : ''}
            </p>
            <p className="mt-1 text-sm">Reste dû : {formatMad(remaining)}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setEditingSafety((value) => !value)}>
            {editingSafety ? 'Fermer' : 'Dossier clinique'}
          </Button>
        </div>
        {patient.allergies ? (
          <p className="mt-3 rounded-lg bg-[var(--status-alert)] px-3 py-2 text-sm text-[var(--status-alert-foreground)]">
            Allergie / contre-indication : {patient.allergies}
          </p>
        ) : null}
        {patient.chronicConditions ? (
          <p className="mt-2 text-sm">Suivi : {patient.chronicConditions}</p>
        ) : null}
        {patient.medications ? (
          <p className="mt-1 text-sm">Traitement en cours : {patient.medications}</p>
        ) : null}
        {editingSafety ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Input
              value={safety.bloodType}
              onChange={(event) => setSafety({ ...safety, bloodType: event.target.value })}
              placeholder="Groupe sanguin"
            />
            <Input
              value={safety.allergies}
              onChange={(event) => setSafety({ ...safety, allergies: event.target.value })}
              placeholder="Allergies"
            />
            <Input
              value={safety.chronicConditions}
              onChange={(event) => setSafety({ ...safety, chronicConditions: event.target.value })}
              placeholder="Maladies suivies"
            />
            <Input
              value={safety.medications}
              onChange={(event) => setSafety({ ...safety, medications: event.target.value })}
              placeholder="Traitements en cours"
            />
            <Button className="sm:col-span-2 w-fit" disabled={pending} onClick={() => void saveSafety()}>
              Enregistrer
            </Button>
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <form
          className="rounded-xl border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void saveVital()
          }}
        >
          <h2 className="font-semibold">Constantes</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Input value={vital.systolic} onChange={(event) => setVital({ ...vital, systolic: event.target.value })} placeholder="Tension systolique" />
            <Input value={vital.diastolic} onChange={(event) => setVital({ ...vital, diastolic: event.target.value })} placeholder="Tension diastolique" />
            <Input value={vital.heartRate} onChange={(event) => setVital({ ...vital, heartRate: event.target.value })} placeholder="Pouls" />
            <Input value={vital.spo2} onChange={(event) => setVital({ ...vital, spo2: event.target.value })} placeholder="SpO2" />
            <Input value={vital.weightKg} onChange={(event) => setVital({ ...vital, weightKg: event.target.value })} placeholder="Poids (kg)" />
            <Input value={vital.heightCm} onChange={(event) => setVital({ ...vital, heightCm: event.target.value })} placeholder="Taille (cm)" />
            <Input value={vital.temperature} onChange={(event) => setVital({ ...vital, temperature: event.target.value })} placeholder="Température" />
          </div>
          <Button className="mt-3" type="submit" disabled={pending}>
            Enregistrer les constantes
          </Button>
        </form>
        <div className="rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Dernières mesures</h2>
          {latestVital ? (
            <div className="mt-3 text-sm">
              <p>
                {latestVital.systolic ?? '—'}/{latestVital.diastolic ?? '—'} mmHg · Pouls{' '}
                {latestVital.heartRate ?? '—'} · SpO2 {latestVital.spo2 ?? '—'}
              </p>
              <p className="mt-1">
                {latestVital.weightKg ?? '—'} kg
                {previousWeight !== null && latestVital.weightKg !== null
                  ? latestVital.weightKg > previousWeight
                    ? ' · poids en hausse'
                    : latestVital.weightKg < previousWeight
                      ? ' · poids en baisse'
                      : ' · poids stable'
                  : ''}
                {' · '}
                {latestVital.heightCm ?? '—'} cm · IMC {latestVital.bmi ?? bodyMassIndex(latestVital.weightKg, latestVital.heightCm) ?? '—'}
              </p>
              <p className="mt-1 text-muted-foreground">{formatDate(latestVital.recordedAt.slice(0, 10))}</p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Aucune constante enregistrée.</p>
          )}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Consultation et ordonnance</h2>
          <div className="flex flex-wrap gap-2">
            {prescriptionPresets.map((preset) => (
              <Button key={preset.id} type="button" size="sm" variant="outline" onClick={() => setLines(preset.lines)}>
                {preset.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid gap-3">
          <Input type="date" value={consultedAt} onChange={(event) => setConsultedAt(event.target.value)} />
          <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motif" />
          <Textarea value={anamnesis} onChange={(event) => setAnamnesis(event.target.value)} placeholder="Anamnèse" />
          <Input value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} placeholder="Diagnostic" />
          <Textarea value={consultNotes} onChange={(event) => setConsultNotes(event.target.value)} placeholder="Notes cliniques" />
          {lines.map((line, index) => (
            <div key={index} className="grid gap-2 md:grid-cols-5">
              <Input value={line.medication} placeholder="Médicament" onChange={(event) => updateLine(setLines, index, { medication: event.target.value })} />
              <Input value={line.dosage} placeholder="Posologie" onChange={(event) => updateLine(setLines, index, { dosage: event.target.value })} />
              <Input value={line.frequency} placeholder="Fréquence" onChange={(event) => updateLine(setLines, index, { frequency: event.target.value })} />
              <Input value={line.duration} placeholder="Durée" onChange={(event) => updateLine(setLines, index, { duration: event.target.value })} />
              <Input value={line.instructions} placeholder="Instructions" onChange={(event) => updateLine(setLines, index, { instructions: event.target.value })} />
            </div>
          ))}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setLines((current) => [...current, { ...emptyLine }])}>
              Ajouter une ligne
            </Button>
            <Button type="button" disabled={pending} onClick={() => void saveConsultation()}>
              Enregistrer la consultation
            </Button>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-3">
          {file.consultations.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune consultation enregistrée.</p>
          ) : (
            file.consultations.map((consultation) => (
              <article key={consultation.id} className="rounded-lg border p-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{formatDate(consultation.consultedAt)}</p>
                    {consultation.diagnosis ? <p>Diagnostic : {consultation.diagnosis}</p> : null}
                    {consultation.reason ? <p className="text-muted-foreground">{consultation.reason}</p> : null}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void clinicOrFail()
                        .then((clinic) =>
                          printDocument({
                            title: consultation.lines.length > 0 ? 'Ordonnance médicale' : 'Compte-rendu',
                            patientName: patient.fullName,
                            clinic,
                            meta: [formatDate(consultation.consultedAt)],
                            sections: [
                              { heading: 'Motif', text: consultation.reason ?? '—' },
                              { heading: 'Diagnostic', text: consultation.diagnosis ?? '—' },
                              { heading: 'Notes', text: consultation.notes ?? '—' },
                            ],
                            table:
                              consultation.lines.length > 0
                                ? {
                                    columns: ['Médicament', 'Posologie', 'Fréquence', 'Durée'],
                                    rows: consultation.lines.map((line) => [
                                      line.medication,
                                      line.dosage,
                                      line.frequency,
                                      line.duration,
                                    ]),
                                  }
                                : undefined,
                          }),
                        )
                        .catch((error: unknown) => toast.error(errorMessage(error, 'Impression impossible.')))
                    }
                  >
                    Imprimer
                  </Button>
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Certificat et orientation</h2>
        <div className="mt-3 grid gap-3">
          <Select value={certificateKind} onChange={(event) => setCertificateKind(event.target.value as CertificateKind)}>
            {(Object.keys(certificateKindLabels) as CertificateKind[]).map((kind) => (
              <option key={kind} value={kind}>
                {certificateKindLabels[kind]}
              </option>
            ))}
          </Select>
          <Input type="date" value={certificateDate} onChange={(event) => setCertificateDate(event.target.value)} />
          <Textarea value={certificateBody} onChange={(event) => setCertificateBody(event.target.value)} placeholder="Texte du document" />
          <Button className="w-fit" disabled={pending} onClick={() => void saveCertificate()}>
            Enregistrer le document
          </Button>
        </div>
        <div className="mt-4 flex flex-col gap-2">
          {file.certificates.map((certificate) => (
            <div key={certificate.id} className="flex items-center justify-between gap-3 text-sm">
              <span>
                {certificateKindLabels[certificate.kind]} · {formatDate(certificate.issuedAt)}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void clinicOrFail()
                    .then((clinic) =>
                      printDocument({
                        title:
                          certificate.kind === 'REFERRAL' ? "Lettre d'orientation" : 'Certificat médical',
                        patientName: patient.fullName,
                        clinic,
                        meta: [formatDate(certificate.issuedAt), certificateKindLabels[certificate.kind]],
                        sections: [{ heading: 'Texte', text: certificate.body }],
                      }),
                    )
                    .catch((error: unknown) => toast.error(errorMessage(error, 'Impression impossible.')))
                }
              >
                Imprimer
              </Button>
            </div>
          ))}
        </div>
      </section>

      {file.payments.length > 0 ? (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Reçus</h2>
          <div className="mt-3 flex flex-col gap-2">
            {file.payments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between text-sm">
                <span>
                  {formatDate(payment.paymentDate)} · {paymentKindLabels[payment.kind]} ·{' '}
                  {formatMad(signedAmount(payment.kind, payment.amount))}
                </span>
                <Button size="sm" variant="outline" onClick={() => void printReceipt(payment)}>
                  Imprimer le reçu
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}

function updateLine(
  setLines: (value: (current: LineDraft[]) => LineDraft[]) => void,
  index: number,
  patch: Partial<LineDraft>,
) {
  setLines((current) => current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)))
}
