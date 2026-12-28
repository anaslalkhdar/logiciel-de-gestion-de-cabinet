import { IpcChannels } from '@shared/ipc'
import {
  callNextPatient,
  createAppointment,
  listAppointments,
  updateAppointment,
} from '../services/appointment.service'
import {
  createCertificate,
  createConsultation,
  createVital,
  getClinicProfile,
  saveClinicProfile,
} from '../services/clinical.service'
import { createBackup, restoreBackup } from '../services/backup.service'
import { getDashboard } from '../services/dashboard.service'
import { getHealthStatus } from '../services/health.service'
import {
  createPatient,
  deletePatient,
  getPatientFile,
  listPatients,
  updatePatient,
} from '../services/patient.service'
import {
  createPayment,
  deletePayment,
  getPaymentSummary,
  listPayments,
  refundPayment,
  updatePayment,
} from '../services/payment.service'
import { getReport } from '../services/report.service'
import { createSessionProgram, deleteSession, listSessions, updateSession } from '../services/session.service'
import { registerHandler } from './handle'

export function registerIpc(): void {
  registerHandler(IpcChannels.healthCheck, () => getHealthStatus())
  registerHandler(IpcChannels.patientsList, (query: string) => listPatients({ query }))
  registerHandler(IpcChannels.patientsGet, (id: string) => getPatientFile(id))
  registerHandler(IpcChannels.patientsCreate, (input: unknown) => createPatient(input))
  registerHandler(IpcChannels.patientsUpdate, (input: unknown) => updatePatient(input))
  registerHandler(IpcChannels.patientsDelete, (id: string) => deletePatient(id))
  registerHandler(IpcChannels.sessionsList, (input: unknown) => listSessions(input))
  registerHandler(IpcChannels.sessionsCreateProgram, (input: unknown) => createSessionProgram(input))
  registerHandler(IpcChannels.sessionsUpdate, (input: unknown) => updateSession(input))
  registerHandler(IpcChannels.sessionsDelete, (id: string) => deleteSession(id))
  registerHandler(IpcChannels.paymentsList, () => listPayments())
  registerHandler(IpcChannels.paymentsSummary, () => getPaymentSummary())
  registerHandler(IpcChannels.paymentsCreate, (input: unknown) => createPayment(input))
  registerHandler(IpcChannels.paymentsUpdate, (input: unknown) => updatePayment(input))
  registerHandler(IpcChannels.paymentsRefund, (input: unknown) => refundPayment(input))
  registerHandler(IpcChannels.paymentsDelete, (id: string) => deletePayment(id))
  registerHandler(IpcChannels.appointmentsList, (input: unknown) => listAppointments(input))
  registerHandler(IpcChannels.appointmentsCreate, (input: unknown) => createAppointment(input))
  registerHandler(IpcChannels.appointmentsUpdate, (input: unknown) => updateAppointment(input))
  registerHandler(IpcChannels.appointmentsCallNext, (date: string) => callNextPatient({ date }))
  registerHandler(IpcChannels.clinicalVital, (input: unknown) => createVital(input))
  registerHandler(IpcChannels.clinicalConsultation, (input: unknown) => createConsultation(input))
  registerHandler(IpcChannels.clinicalCertificate, (input: unknown) => createCertificate(input))
  registerHandler(IpcChannels.clinicalClinicGet, () => getClinicProfile())
  registerHandler(IpcChannels.clinicalClinicSave, (input: unknown) => saveClinicProfile(input))
  registerHandler(IpcChannels.dashboardGet, () => getDashboard())
  registerHandler(IpcChannels.reportsGet, (input: unknown) => getReport(input))
  registerHandler(IpcChannels.backupCreate, () => createBackup('backup'))
  registerHandler(IpcChannels.backupExport, () => createBackup('export'))
  registerHandler(IpcChannels.backupRestore, () => restoreBackup())
}
