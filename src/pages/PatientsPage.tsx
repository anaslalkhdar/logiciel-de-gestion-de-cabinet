import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { PatientDto } from '@shared/types'
import type { PatientInput } from '@shared/validation'
import { patientSchema } from '@shared/validation'
import { formatDate } from '@shared/dates'
import { Field } from '@/components/field'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { Textarea } from '@/components/ui/textarea'
import { call, errorMessage } from '@/lib/call'
import { useNavigation } from '@/lib/navigation'
import { getCabinetApi } from '@/services/ipc'

const emptyPatient: PatientInput = {
  firstName: '',
  lastName: '',
  phone: '',
  cin: '',
  dateOfBirth: '',
  address: '',
  notes: '',
  bloodType: '',
  allergies: '',
  chronicConditions: '',
  medications: '',
}

export function PatientsPage() {
  const { open, intent, clearIntent } = useNavigation()
  const [query, setQuery] = useState('')
  const [patients, setPatients] = useState<PatientDto[]>([])
  const [editing, setEditing] = useState<PatientDto | null>(null)
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState(false)
  const [toDelete, setToDelete] = useState<PatientDto | null>(null)
  const form = useForm<PatientInput>({
    resolver: zodResolver(patientSchema),
    defaultValues: emptyPatient,
  })

  const load = async (search = query) => {
    setPatients(await call(getCabinetApi().patients.list(search)))
  }

  useEffect(() => {
    let cancelled = false
    void call(getCabinetApi().patients.list(query))
      .then((result) => {
        if (!cancelled) {
          setPatients(result)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error(errorMessage(error, 'Impossible de charger les patients.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [query])

  const openCreate = () => {
    form.reset(emptyPatient)
    setCreating(true)
  }

  useEffect(() => {
    if (intent !== 'create-patient') {
      return
    }
    openCreate()
    clearIntent()
  }, [intent, clearIntent])

  const openEdit = (patient: PatientDto) => {
    form.reset({
      firstName: patient.firstName,
      lastName: patient.lastName,
      phone: patient.phone,
      cin: patient.cin ?? '',
      dateOfBirth: patient.dateOfBirth ?? '',
      address: patient.address ?? '',
      notes: patient.notes ?? '',
      bloodType: patient.bloodType ?? '',
      allergies: patient.allergies ?? '',
      chronicConditions: patient.chronicConditions ?? '',
      medications: patient.medications ?? '',
    })
    setEditing(patient)
  }

  const submit = form.handleSubmit(async (values) => {
    setPending(true)
    try {
      if (editing) {
        await call(getCabinetApi().patients.update({ ...values, id: editing.id }))
        toast.success('Patient modifié.')
      } else {
        await call(getCabinetApi().patients.create(values))
        toast.success('Patient ajouté.')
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

  const remove = async () => {
    if (!toDelete) return
    setPending(true)
    try {
      await call(getCabinetApi().patients.delete(toDelete.id))
      toast.success('Patient supprimé.')
      setToDelete(null)
      await load()
    } catch (error) {
      toast.error(errorMessage(error, 'Suppression impossible.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Patients"
        description="Le nom, le prénom, le téléphone et le CIN suffisent pour créer un dossier."
        action={<Button onClick={openCreate}>Ajouter un patient</Button>}
      />
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Nom, prénom, téléphone ou CIN"
        className="max-w-md"
      />
      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Patient</th>
              <th className="px-4 py-3 font-medium">Téléphone</th>
              <th className="px-4 py-3 font-medium">CIN</th>
              <th className="px-4 py-3 font-medium">Naissance</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {patients.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  Aucun patient.
                </td>
              </tr>
            ) : (
              patients.map((patient) => (
                <tr key={patient.id} className="border-t">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      className="font-medium text-primary hover:underline"
                      onClick={() => open({ page: 'patient', id: patient.id })}
                    >
                      {patient.fullName}
                    </button>
                  </td>
                  <td className="px-4 py-3">{patient.phone}</td>
                  <td className="px-4 py-3">{patient.cin ?? '—'}</td>
                  <td className="px-4 py-3">{formatDate(patient.dateOfBirth)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEdit(patient)}>
                        Modifier
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setToDelete(patient)}>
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

      <Modal
        open={creating || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false)
            setEditing(null)
          }
        }}
        title={editing ? 'Modifier le patient' : 'Ajouter un patient'}
      >
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prénom" error={form.formState.errors.firstName?.message}>
              <Input {...form.register('firstName')} />
            </Field>
            <Field label="Nom" error={form.formState.errors.lastName?.message}>
              <Input {...form.register('lastName')} />
            </Field>
          </div>
          <Field label="Téléphone" error={form.formState.errors.phone?.message}>
            <Input {...form.register('phone')} />
          </Field>
          <Field label="CIN" error={form.formState.errors.cin?.message}>
            <Input {...form.register('cin')} />
          </Field>
          <div className={editing ? 'grid gap-4' : 'hidden'}>
          <Field label="Date de naissance" error={form.formState.errors.dateOfBirth?.message}>
            <Input type="date" {...form.register('dateOfBirth')} />
          </Field>
          <Field label="Adresse" error={form.formState.errors.address?.message}>
            <Input {...form.register('address')} />
          </Field>
          <Field label="Notes" error={form.formState.errors.notes?.message}>
            <Textarea {...form.register('notes')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Groupe sanguin" error={form.formState.errors.bloodType?.message}>
              <Input {...form.register('bloodType')} />
            </Field>
            <Field label="Allergies" error={form.formState.errors.allergies?.message}>
              <Input {...form.register('allergies')} />
            </Field>
            <Field label="Maladies suivies" error={form.formState.errors.chronicConditions?.message}>
              <Input {...form.register('chronicConditions')} />
            </Field>
            <Field label="Traitements en cours" error={form.formState.errors.medications?.message}>
              <Input {...form.register('medications')} />
            </Field>
          </div>
          </div>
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
            <Button type="submit" disabled={pending}>
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null)
        }}
        title="Supprimer le patient"
        description={
          toDelete
            ? `Supprimer le dossier de ${toDelete.fullName} ? Les séances, rendez-vous et paiements associés seront aussi supprimés.`
            : ''
        }
        confirmLabel="Supprimer"
        destructive
        pending={pending}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
