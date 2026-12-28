export type SessionStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED'
export type AppointmentStatus =
  | 'SCHEDULED'
  | 'WAITING'
  | 'IN_CONSULTATION'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'
export type PaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'CHECK' | 'OTHER'
export type PaymentKind = 'PAYMENT' | 'REFUND'
export type DossierStatus = 'PAID' | 'PARTIAL' | 'UNPAID'
export type CertificateKind = 'REST' | 'FITNESS' | 'SCHOOL' | 'REFERRAL' | 'OTHER'

export interface PatientDto {
  id: string
  firstName: string
  lastName: string
  fullName: string
  dateOfBirth: string | null
  phone: string
  cin: string | null
  address: string | null
  notes: string | null
  bloodType: string | null
  allergies: string | null
  chronicConditions: string | null
  medications: string | null
  createdAt: string
  updatedAt: string
}

export interface ProgramDto {
  id: string
  totalSessions: number
  pricePerSession: number
  completedSessions: number
  remainingSessions: number
  createdAt: string
}

export interface SessionDto {
  id: string
  patientId: string
  patientName: string
  programId: string | null
  programTotal: number | null
  sessionNumber: number
  date: string | null
  status: SessionStatus
  price: number
  paid: boolean
  amountPaid: number
  amountDue: number
  notes: string | null
}

export interface PaymentEventDto {
  id: string
  action: string
  detail: string
  createdAt: string
}

export interface PaymentDto {
  id: string
  patientId: string
  patientName: string
  phone: string
  sessionId: string | null
  sessionLabel: string | null
  amount: number
  paymentDate: string
  paymentMethod: PaymentMethod
  kind: PaymentKind
  reversesId: string | null
  notes: string | null
  events: PaymentEventDto[]
}

export interface AppointmentDto {
  id: string
  patientId: string
  patientName: string
  phone: string
  date: string
  startTime: string
  endTime: string
  status: AppointmentStatus
  notes: string | null
  waitMinutes: number | null
}

export interface PatientSummary {
  totalSessions: number
  completedSessions: number
  remainingSessions: number
  pricePerSession: number | null
  totalAmount: number
  paidAmount: number
  remainingAmount: number
}

export interface VitalDto {
  id: string
  recordedAt: string
  systolic: number | null
  diastolic: number | null
  heartRate: number | null
  weightKg: number | null
  heightCm: number | null
  temperature: number | null
  spo2: number | null
  bmi: number | null
}

export interface PrescriptionLineDto {
  medication: string
  dosage: string
  frequency: string
  duration: string
  instructions: string | null
}

export interface ConsultationDto {
  id: string
  consultedAt: string
  reason: string | null
  anamnesis: string | null
  diagnosis: string | null
  notes: string | null
  lines: PrescriptionLineDto[]
}

export interface CertificateDto {
  id: string
  kind: CertificateKind
  body: string
  issuedAt: string
}

export interface ClinicProfileDto {
  name: string
  specialty: string | null
  doctorName: string | null
  address: string | null
  phone: string | null
  taxId: string | null
  footerNote: string | null
}

export interface PatientFile {
  patient: PatientDto
  summary: PatientSummary
  programs: ProgramDto[]
  sessions: SessionDto[]
  payments: PaymentDto[]
  vitals: VitalDto[]
  consultations: ConsultationDto[]
  certificates: CertificateDto[]
}

export interface MoneySummary {
  totalAmount: number
  paidAmount: number
  remainingAmount: number
}

export interface MonthPoint {
  label: string
  value: number
}

export interface DashboardData {
  patientCount: number
  sessionsToday: number
  sessionsCompletedToday: number
  appointmentsToday: number
  waitingCount: number
  averageWaitMinutes: number
  monthRevenue: number
  unpaidAmount: number
  revenueByMonth: MonthPoint[]
  sessionsByMonth: MonthPoint[]
  patientsByMonth: MonthPoint[]
  appointmentsByMonth: MonthPoint[]
}

export interface ReportData {
  from: string
  to: string
  dailyRevenue: MonthPoint[]
  monthlyRevenue: MonthPoint[]
  patientCount: number
  newPatients: number
  sessionCount: number
  paidSessions: number
  unpaidSessions: number
  totalAmount: number
  paidAmount: number
  remainingAmount: number
  collected: number
  refunds: number
  byMethod: MonthPoint[]
  paidDossiers: number
  partialDossiers: number
  unpaidDossiers: number
  completedSessions: number
  cancelledSessions: number
  noShowAppointments: number
  cancelledAppointments: number
  returningPatients: number
  consultationCount: number
  topActs: MonthPoint[]
}

export interface BackupResult {
  cancelled: boolean
  filePath: string | null
  loggedOut: boolean
}
