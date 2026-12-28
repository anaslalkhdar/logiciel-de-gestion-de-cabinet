import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { ClinicInput } from '@shared/validation'
import { Field } from '@/components/field'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useTheme } from '@/hooks/use-theme'
import { call, errorMessage } from '@/lib/call'
import { logoutWeb, restoreSqlBackup } from '@/services/http-api'
import { getCabinetApi } from '@/services/ipc'

export function SettingsPage() {
  const desktop = Boolean(window.cabinet)
  const { theme, toggleTheme } = useTheme()
  const [pending, setPending] = useState(false)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [sqlBackup, setSqlBackup] = useState<string | null>(null)
  const [clinic, setClinic] = useState<ClinicInput | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    void call(getCabinetApi().clinical.getClinic())
      .then((profile) => {
        if (!cancelled) {
          setClinic({
            name: profile.name,
            specialty: profile.specialty ?? '',
            doctorName: profile.doctorName ?? '',
            address: profile.address ?? '',
            phone: profile.phone ?? '',
            taxId: profile.taxId ?? '',
            footerNote: profile.footerNote ?? '',
          })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error(errorMessage(error, 'Fiche du cabinet indisponible.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const saveClinic = async () => {
    if (!clinic) {
      return
    }
    setPending(true)
    try {
      const saved = await call(getCabinetApi().clinical.saveClinic(clinic))
      setClinic({
        name: saved.name,
        specialty: saved.specialty ?? '',
        doctorName: saved.doctorName ?? '',
        address: saved.address ?? '',
        phone: saved.phone ?? '',
        taxId: saved.taxId ?? '',
        footerNote: saved.footerNote ?? '',
      })
      toast.success('Cabinet enregistré.')
    } catch (error) {
      toast.error(errorMessage(error, 'Enregistrement impossible.'))
    } finally {
      setPending(false)
    }
  }

  const createBackup = async () => {
    setPending(true)
    try {
      const result = await call(getCabinetApi().backup.create())
      if (!result.cancelled && result.filePath) {
        toast.success('Sauvegarde créée.')
      }
    } catch (error) {
      toast.error(errorMessage(error, 'Sauvegarde impossible.'))
    } finally {
      setPending(false)
    }
  }

  const exportAll = async () => {
    setPending(true)
    try {
      const result = await call(getCabinetApi().backup.exportAll())
      if (!result.cancelled && result.filePath) {
        toast.success('Export créé.')
      }
    } catch (error) {
      toast.error(errorMessage(error, 'Export impossible.'))
    } finally {
      setPending(false)
    }
  }

  const restore = async () => {
    setPending(true)
    try {
      if (desktop) {
        const result = await call(getCabinetApi().backup.restore())
        if (result.cancelled) {
          setRestoreOpen(false)
          return
        }
      } else if (!sqlBackup) {
        setRestoreOpen(false)
        return
      } else {
        await restoreSqlBackup(sqlBackup)
        setSqlBackup(null)
      }
      toast.success('Sauvegarde restaurée.')
      setRestoreOpen(false)
    } catch (error) {
      toast.error(errorMessage(error, 'Restauration impossible.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title="Paramètres" description="Cabinet, apparence et sauvegarde des données." />
      <Card>
        <CardHeader>
          <CardTitle>Cabinet</CardTitle>
          <CardDescription>Ces informations apparaissent sur les documents imprimés.</CardDescription>
        </CardHeader>
        <CardContent>
          {clinic ? (
            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                void saveClinic()
              }}
            >
              <Field label="Nom">
                <Input value={clinic.name} onChange={(event) => setClinic({ ...clinic, name: event.target.value })} />
              </Field>
              <Field label="Spécialité">
                <Input
                  value={clinic.specialty}
                  placeholder="Médecine générale"
                  onChange={(event) => setClinic({ ...clinic, specialty: event.target.value })}
                />
              </Field>
              <Field label="Médecin">
                <Input
                  value={clinic.doctorName}
                  onChange={(event) => setClinic({ ...clinic, doctorName: event.target.value })}
                />
              </Field>
              <Field label="Adresse">
                <Input
                  value={clinic.address}
                  onChange={(event) => setClinic({ ...clinic, address: event.target.value })}
                />
              </Field>
              <Field label="Téléphone">
                <Input value={clinic.phone} onChange={(event) => setClinic({ ...clinic, phone: event.target.value })} />
              </Field>
              <Field label="Identifiant fiscal">
                <Input value={clinic.taxId} onChange={(event) => setClinic({ ...clinic, taxId: event.target.value })} />
              </Field>
              <Field label="Pied de page">
                <Textarea
                  value={clinic.footerNote}
                  onChange={(event) => setClinic({ ...clinic, footerNote: event.target.value })}
                />
              </Field>
              <Button type="submit" disabled={pending} className="w-fit">
                Enregistrer le cabinet
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Apparence</CardTitle>
          <CardDescription>Le thème est enregistré sur cet ordinateur.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={toggleTheme}>
            {theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Sauvegarde</CardTitle>
          <CardDescription>
            {desktop
              ? 'Une copie de la base actuelle est conservée dans data avant chaque restauration.'
              : 'La sauvegarde télécharge une copie PostgreSQL. La restauration remplace les données du serveur.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button onClick={() => void createBackup()} disabled={pending}>
            Créer une sauvegarde
          </Button>
          <Button variant="outline" onClick={() => void exportAll()} disabled={pending}>
            Exporter toutes les données
          </Button>
          {desktop ? (
            <Button variant="outline" onClick={() => setRestoreOpen(true)} disabled={pending}>
              Restaurer une sauvegarde
            </Button>
          ) : (
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={pending}>
              Restaurer une sauvegarde
            </Button>
          )}
          {desktop ? null : (
            <Button variant="ghost" onClick={() => void logoutWeb()} disabled={pending}>
              Se déconnecter
            </Button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".sql,text/plain"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) {
                return
              }
              void file.text().then((text) => {
                setSqlBackup(text)
                setRestoreOpen(true)
              })
            }}
          />
        </CardContent>
      </Card>
      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title="Restaurer une sauvegarde"
        description={
          desktop
            ? 'La base actuelle sera remplacée par le fichier choisi.'
            : 'Les données actuelles du serveur seront remplacées par ce fichier SQL.'
        }
        confirmLabel={desktop ? 'Choisir un fichier' : 'Restaurer'}
        destructive
        pending={pending}
        onConfirm={() => void restore()}
      />
    </div>
  )
}
