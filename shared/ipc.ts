export const IpcChannels = {
  healthCheck: 'health:check',
  patientsList: 'patients:list',
  patientsGet: 'patients:get',
  patientsCreate: 'patients:create',
  patientsUpdate: 'patients:update',
  patientsDelete: 'patients:delete',
  sessionsList: 'sessions:list',
  sessionsCreateProgram: 'sessions:create-program',
  sessionsUpdate: 'sessions:update',
  sessionsDelete: 'sessions:delete',
  paymentsList: 'payments:list',
  paymentsCreate: 'payments:create',
  paymentsUpdate: 'payments:update',
  paymentsRefund: 'payments:refund',
  paymentsDelete: 'payments:delete',
  paymentsSummary: 'payments:summary',
  appointmentsList: 'appointments:list',
  appointmentsCreate: 'appointments:create',
  appointmentsUpdate: 'appointments:update',
  appointmentsCallNext: 'appointments:call-next',
  clinicalVital: 'clinical:vital',
  clinicalConsultation: 'clinical:consultation',
  clinicalCertificate: 'clinical:certificate',
  clinicalClinicGet: 'clinical:clinic-get',
  clinicalClinicSave: 'clinical:clinic-save',
  dashboardGet: 'dashboard:get',
  reportsGet: 'reports:get',
  backupCreate: 'backup:create',
  backupExport: 'backup:export',
  backupRestore: 'backup:restore',
} as const

export interface HealthStatus {
  appName: string
  database: 'connected'
  patientCount: number
}

export type IpcSuccess<T> = {
  ok: true
  data: T
}

export type IpcFailure = {
  ok: false
  error: string
}

export type IpcResult<T> = IpcSuccess<T> | IpcFailure
