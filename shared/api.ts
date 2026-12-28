import type { HealthStatus, IpcResult } from './ipc'
import type {
  AppointmentDto,
  BackupResult,
  ClinicProfileDto,
  ConsultationDto,
  DashboardData,
  MoneySummary,
  PatientDto,
  PatientFile,
  PaymentDto,
  ReportData,
  SessionDto,
  VitalDto,
} from './types'
import type {
  AppointmentInput,
  AppointmentUpdateInput,
  CertificateInput,
  ClinicInput,
  ConsultationInput,
  DateRangeInput,
  PatientInput,
  PatientUpdateInput,
  PaymentInput,
  PaymentRefundInput,
  PaymentUpdateInput,
  SessionListInput,
  SessionProgramInput,
  SessionUpdateInput,
  VitalInput,
} from './validation'

export interface CabinetApi {
  health: {
    check: () => Promise<IpcResult<HealthStatus>>
  }
  patients: {
    list: (query: string) => Promise<IpcResult<PatientDto[]>>
    get: (id: string) => Promise<IpcResult<PatientFile>>
    create: (input: PatientInput) => Promise<IpcResult<PatientDto>>
    update: (input: PatientUpdateInput) => Promise<IpcResult<PatientDto>>
    delete: (id: string) => Promise<IpcResult<null>>
  }
  sessions: {
    list: (input: SessionListInput) => Promise<IpcResult<SessionDto[]>>
    createProgram: (input: SessionProgramInput) => Promise<IpcResult<null>>
    update: (input: SessionUpdateInput) => Promise<IpcResult<SessionDto>>
    delete: (id: string) => Promise<IpcResult<null>>
  }
  payments: {
    list: () => Promise<IpcResult<PaymentDto[]>>
    summary: () => Promise<IpcResult<MoneySummary>>
    create: (input: PaymentInput) => Promise<IpcResult<PaymentDto>>
    update: (input: PaymentUpdateInput) => Promise<IpcResult<PaymentDto>>
    refund: (input: PaymentRefundInput) => Promise<IpcResult<PaymentDto>>
    delete: (id: string) => Promise<IpcResult<null>>
  }
  appointments: {
    list: (input: DateRangeInput) => Promise<IpcResult<AppointmentDto[]>>
    create: (input: AppointmentInput) => Promise<IpcResult<AppointmentDto>>
    update: (input: AppointmentUpdateInput) => Promise<IpcResult<AppointmentDto>>
    callNext: (date: string) => Promise<IpcResult<AppointmentDto | null>>
  }
  clinical: {
    addVital: (input: VitalInput) => Promise<IpcResult<VitalDto>>
    saveConsultation: (input: ConsultationInput) => Promise<IpcResult<ConsultationDto>>
    saveCertificate: (input: CertificateInput) => Promise<IpcResult<null>>
    getClinic: () => Promise<IpcResult<ClinicProfileDto>>
    saveClinic: (input: ClinicInput) => Promise<IpcResult<ClinicProfileDto>>
  }
  dashboard: {
    get: () => Promise<IpcResult<DashboardData>>
  }
  reports: {
    get: (input: DateRangeInput) => Promise<IpcResult<ReportData>>
  }
  backup: {
    create: () => Promise<IpcResult<BackupResult>>
    exportAll: () => Promise<IpcResult<BackupResult>>
    restore: () => Promise<IpcResult<BackupResult>>
  }
}
