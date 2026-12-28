import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  formatDate,
  formatNumber,
  parseDateOnly,
  startOfMonthDateOnly,
  toDateOnly,
  todayDateOnly,
  addDays,
} from '@shared/dates'
import { formatMad } from '@shared/money'
import type { ReportData } from '@shared/types'
import { BarChartCard } from '@/components/bar-chart-card'
import { PageHeader } from '@/components/page-header'
import { StatCard } from '@/components/stat-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { call, errorMessage } from '@/lib/call'
import { downloadCsv } from '@/lib/csv'
import { getCabinetApi } from '@/services/ipc'

type ReportPreset = 'today' | 'week' | 'month' | 'lastMonth' | 'custom'

const presetLabels: Record<ReportPreset, string> = {
  today: "Aujourd'hui",
  week: '7 jours',
  month: 'Ce mois',
  lastMonth: 'Mois dernier',
  custom: 'Personnalisé',
}

function presetRange(preset: Exclude<ReportPreset, 'custom'>): { from: string; to: string } {
  const today = todayDateOnly()
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'week':
      return { from: addDays(today, -6), to: today }
    case 'month':
      return { from: startOfMonthDateOnly(), to: today }
    case 'lastMonth': {
      const start = parseDateOnly(startOfMonthDateOnly())
      const previous = new Date(start.getFullYear(), start.getMonth() - 1, 1)
      const end = new Date(start.getFullYear(), start.getMonth(), 0)
      return { from: toDateOnly(previous) ?? today, to: toDateOnly(end) ?? today }
    }
    default: {
      const exhaustive: never = preset
      return exhaustive
    }
  }
}

function periodIsEmpty(report: ReportData): boolean {
  return (
    report.collected === 0 &&
    report.refunds === 0 &&
    report.sessionCount === 0 &&
    report.cancelledSessions === 0 &&
    report.noShowAppointments === 0 &&
    report.cancelledAppointments === 0 &&
    report.newPatients === 0 &&
    report.returningPatients === 0 &&
    report.consultationCount === 0
  )
}

export function ReportsPage() {
  const initial = presetRange('month')
  const [preset, setPreset] = useState<ReportPreset>('month')
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [report, setReport] = useState<ReportData | null>(null)

  const applyPreset = (next: Exclude<ReportPreset, 'custom'>) => {
    const range = presetRange(next)
    setPreset(next)
    setFrom(range.from)
    setTo(range.to)
  }

  useEffect(() => {
    if (from > to) {
      setReport(null)
      return
    }
    let cancelled = false
    void call(getCabinetApi().reports.get({ from, to }))
      .then((next) => {
        if (!cancelled) {
          setReport(next)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error(errorMessage(error, 'Impossible de charger les rapports.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [from, to])

  const empty = report ? periodIsEmpty(report) : false

  const exportCsv = () => {
    if (!report) {
      return
    }
    downloadCsv(`rapport-${report.from}-${report.to}.csv`, [
      ['Indicateur', 'Valeur'],
      ['Du', report.from],
      ['Au', report.to],
      ['Encaissé net (DH)', String(report.collected)],
      ['Remboursements (DH)', String(report.refunds)],
      ['Séances effectuées', String(report.completedSessions)],
      ['Séances annulées', String(report.cancelledSessions)],
      ['Nouveaux patients', String(report.newPatients)],
      ['Patients déjà suivis', String(report.returningPatients)],
      ['Absences', String(report.noShowAppointments)],
      ['Rendez-vous annulés', String(report.cancelledAppointments)],
      ['Consultations', String(report.consultationCount)],
      ['Dossiers payés', String(report.paidDossiers)],
      ['Dossiers partiels', String(report.partialDossiers)],
      ['Dossiers impayés', String(report.unpaidDossiers)],
      [],
      ['Jour', 'Encaissé net (DH)'],
      ...report.dailyRevenue.map((point) => [point.label, String(point.value)]),
      [],
      ['Motif', 'Consultations'],
      ...report.topActs.map((point) => [point.label, String(point.value)]),
    ])
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Rapports"
        description="Ce qui s’est passé sur la période : encaissements, séances, absences et nouveaux patients."
        action={
          <div className="flex gap-2" data-print-hide>
            <Button variant="outline" onClick={() => window.print()} disabled={!report}>
              Imprimer
            </Button>
            <Button variant="outline" onClick={exportCsv} disabled={!report}>
              Exporter CSV
            </Button>
          </div>
        }
      />
      <div className="flex flex-col gap-3" data-print-hide>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(presetLabels) as ReportPreset[]).map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={preset === item ? 'default' : 'outline'}
              onClick={() => {
                if (item === 'custom') {
                  setPreset('custom')
                  return
                }
                applyPreset(item)
              }}
            >
              {presetLabels[item]}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => applyPreset('month')}
          >
            Réinitialiser
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">
            Du
            <Input
              type="date"
              value={from}
              onChange={(event) => {
                setPreset('custom')
                setFrom(event.target.value)
              }}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Au
            <Input
              type="date"
              value={to}
              onChange={(event) => {
                setPreset('custom')
                setTo(event.target.value)
              }}
            />
          </label>
        </div>
        {from > to ? (
          <p className="text-sm text-destructive">La date de fin est avant la date de début.</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Période affichée : {formatDate(from)} – {formatDate(to)}.
          </p>
        )}
      </div>

      {empty ? (
        <p className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          Aucune séance, aucun encaissement et aucune absence sur ces dates. Choisissez une autre
          période, par exemple Ce mois ou Mois dernier.
        </p>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Encaissé" value={report ? formatMad(report.collected) : '…'} hint="Versements moins remboursements." />
        <StatCard label="Remboursements" value={report ? formatMad(report.refunds) : '…'} hint="Somme rendue sur la période." />
        <StatCard
          label="Séances effectuées"
          value={report ? formatNumber(report.completedSessions) : '…'}
          hint={report ? `${formatNumber(report.sessionCount)} séance${report.sessionCount > 1 ? 's' : ''} au calendrier, hors annulations.` : undefined}
        />
        <StatCard
          label="Consultations notées"
          value={report ? formatNumber(report.consultationCount) : '…'}
          hint="Comptes rendus saisis dans le dossier."
        />
        <StatCard label="Nouveaux patients" value={report ? formatNumber(report.newPatients) : '…'} hint="Dossiers créés sur la période." />
        <StatCard
          label="Patients déjà suivis"
          value={report ? formatNumber(report.returningPatients) : '…'}
          hint="Déjà connus, avec une séance sur la période."
        />
        <StatCard label="Absences" value={report ? formatNumber(report.noShowAppointments) : '…'} hint="Rendez-vous marqués absent." />
        <StatCard
          label="Annulations"
          value={report ? formatNumber((report.cancelledAppointments ?? 0) + (report.cancelledSessions ?? 0)) : '…'}
          hint={
            report
              ? `${formatNumber(report.cancelledAppointments)} rendez-vous, ${formatNumber(report.cancelledSessions)} séance${report.cancelledSessions > 1 ? 's' : ''}.`
              : undefined
          }
        />
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-semibold">Situation actuelle des dossiers</h2>
          <p className="text-sm text-muted-foreground">
            Ces trois comptes portent sur tout le cabinet. Ils ne changent pas avec la période.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <StatCard label="Payés" value={report ? formatNumber(report.paidDossiers) : '…'} hint="Séances couvertes par les encaissements." />
          <StatCard label="Partiels" value={report ? formatNumber(report.partialDossiers) : '…'} hint="Un versement existe, il reste un solde." />
          <StatCard label="Impayés" value={report ? formatNumber(report.unpaidDossiers) : '…'} hint="Séances prévues, aucun versement." />
        </div>
      </section>

      {empty ? null : (
        <section className="grid gap-4 xl:grid-cols-2">
          <BarChartCard
            title="Encaissements jour par jour"
            data={report?.dailyRevenue ?? []}
            money
            emptyLabel="Aucun encaissement sur cette période."
          />
          <BarChartCard
            title="Encaissements par mois"
            data={report?.monthlyRevenue ?? []}
            money
            emptyLabel="Aucun encaissement sur cette période."
          />
          <BarChartCard
            title="Motifs de consultation"
            data={report?.topActs ?? []}
            emptyLabel="Aucune consultation notée sur cette période."
          />
        </section>
      )}
    </div>
  )
}
