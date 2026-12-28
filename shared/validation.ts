import { z } from 'zod'

const requiredText = (message: string) => z.string().trim().min(1, message)

const phoneSchema = requiredText('Le téléphone est obligatoire.').refine(
  (value) => value.replace(/\D/g, '').length >= 8,
  'Le téléphone doit contenir au moins 8 chiffres.',
)

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide.')
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide.')

const positiveInt = (required: string, positive: string) =>
  z.number(required).int('Ce nombre doit être un entier.').positive(positive)

const cinSchema = requiredText('Le CIN est obligatoire.').refine(
  (value) => /^[A-Za-z0-9]{4,12}$/.test(value.replace(/\s+/g, '')),
  'Le CIN doit contenir 4 à 12 lettres ou chiffres.',
)

export const patientSchema = z.object({
  firstName: requiredText('Le prénom est obligatoire.'),
  lastName: requiredText('Le nom est obligatoire.'),
  phone: phoneSchema,
  cin: cinSchema,
  dateOfBirth: z.string(),
  address: z.string(),
  notes: z.string(),
  bloodType: z.string(),
  allergies: z.string(),
  chronicConditions: z.string(),
  medications: z.string(),
})

export const patientUpdateSchema = patientSchema.extend({
  id: z.string().min(1, 'Patient introuvable.'),
  cin: z.string(),
})

export const patientQuerySchema = z.object({
  query: z.string(),
})

export const sessionProgramSchema = z.object({
  patientId: z.string().min(1, 'Le patient est obligatoire.'),
  totalSessions: positiveInt(
    'Le nombre de séances est obligatoire.',
    'Le nombre de séances doit être positif.',
  ).max(200, '200 séances maximum.'),
  pricePerSession: positiveInt('Le prix est obligatoire.', 'Le prix doit être positif.'),
  startDate: dateSchema,
})

export const sessionListSchema = z.object({
  query: z.string(),
  status: z.enum(['ALL', 'SCHEDULED', 'COMPLETED', 'CANCELLED']),
  patientId: z.string(),
})

export const sessionUpdateSchema = z.object({
  id: z.string().min(1, 'Séance introuvable.'),
  status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED']),
  date: z.string(),
  notes: z.string(),
})

export const paymentSchema = z.object({
  patientId: z.string().min(1, 'Le patient est obligatoire.'),
  sessionId: z.string(),
  amount: positiveInt('Le montant est obligatoire.', 'Le montant doit être positif.'),
  paymentDate: dateSchema,
  paymentMethod: z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'CHECK', 'OTHER'], {
    error: 'Choisissez un mode de paiement.',
  }),
  notes: z.string(),
})

export const paymentUpdateSchema = paymentSchema.extend({
  id: z.string().min(1, 'Paiement introuvable.'),
})

export const paymentRefundSchema = z.object({
  id: z.string().min(1, 'Paiement introuvable.'),
  amount: positiveInt('Le montant est obligatoire.', 'Le montant doit être positif.'),
  paymentDate: dateSchema,
  reason: requiredText('Indiquez pourquoi ce montant est rendu.'),
})

export const appointmentSchema = z
  .object({
    patientId: z.string().min(1, 'Le patient est obligatoire.'),
    date: dateSchema,
    startTime: timeSchema,
    endTime: timeSchema,
    notes: z.string(),
  })
  .refine((value) => value.endTime > value.startTime, {
    message: "L'heure de fin doit être après l'heure de début.",
    path: ['endTime'],
  })

export const appointmentUpdateSchema = appointmentSchema.and(
  z.object({
    id: z.string().min(1, 'Rendez-vous introuvable.'),
    status: z.enum(['SCHEDULED', 'WAITING', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW']),
  }),
)

export const appointmentRangeSchema = z.object({
  from: dateSchema,
  to: dateSchema,
})

const prescriptionLineSchema = z.object({
  medication: z.string(),
  dosage: z.string(),
  frequency: z.string(),
  duration: z.string(),
  instructions: z.string(),
})

export const vitalSchema = z.object({
  patientId: z.string().min(1, 'Le patient est obligatoire.'),
  systolic: z.string(),
  diastolic: z.string(),
  heartRate: z.string(),
  weightKg: z.string(),
  heightCm: z.string(),
  temperature: z.string(),
  spo2: z.string(),
})

export const consultationSchema = z.object({
  patientId: z.string().min(1, 'Le patient est obligatoire.'),
  consultedAt: dateSchema,
  reason: z.string(),
  anamnesis: z.string(),
  diagnosis: z.string(),
  notes: z.string(),
  lines: z.array(prescriptionLineSchema).max(12, '12 lignes maximum.'),
})

export const certificateSchema = z.object({
  patientId: z.string().min(1, 'Le patient est obligatoire.'),
  kind: z.enum(['REST', 'FITNESS', 'SCHOOL', 'REFERRAL', 'OTHER']),
  body: requiredText('Le texte est obligatoire.'),
  issuedAt: dateSchema,
})

export const clinicSchema = z.object({
  name: requiredText('Le nom du cabinet est obligatoire.'),
  specialty: z.string(),
  doctorName: z.string(),
  address: z.string(),
  phone: z.string(),
  taxId: z.string(),
  footerNote: z.string(),
})

export const callNextSchema = z.object({
  date: dateSchema,
})

export const reportRangeSchema = appointmentRangeSchema.refine((value) => value.to >= value.from, {
  message: 'La date de fin doit être après la date de début.',
  path: ['to'],
})

export type PatientInput = z.infer<typeof patientSchema>
export type PatientUpdateInput = z.infer<typeof patientUpdateSchema>
export type SessionProgramInput = z.infer<typeof sessionProgramSchema>
export type SessionListInput = z.infer<typeof sessionListSchema>
export type SessionUpdateInput = z.infer<typeof sessionUpdateSchema>
export type PaymentInput = z.infer<typeof paymentSchema>
export type PaymentUpdateInput = z.infer<typeof paymentUpdateSchema>
export type PaymentRefundInput = z.infer<typeof paymentRefundSchema>
export type AppointmentInput = z.infer<typeof appointmentSchema>
export type AppointmentUpdateInput = z.infer<typeof appointmentUpdateSchema>
export type DateRangeInput = z.infer<typeof reportRangeSchema>
export type VitalInput = z.infer<typeof vitalSchema>
export type ConsultationInput = z.infer<typeof consultationSchema>
export type CertificateInput = z.infer<typeof certificateSchema>
export type ClinicInput = z.infer<typeof clinicSchema>
