import { contextBridge, ipcRenderer } from 'electron'
import type { CabinetApi } from '@shared/api'
import { IpcChannels } from '@shared/ipc'

const cabinetApi: CabinetApi = {
  health: {
    check: () => ipcRenderer.invoke(IpcChannels.healthCheck),
  },
  patients: {
    list: (query) => ipcRenderer.invoke(IpcChannels.patientsList, query),
    get: (id) => ipcRenderer.invoke(IpcChannels.patientsGet, id),
    create: (input) => ipcRenderer.invoke(IpcChannels.patientsCreate, input),
    update: (input) => ipcRenderer.invoke(IpcChannels.patientsUpdate, input),
    delete: (id) => ipcRenderer.invoke(IpcChannels.patientsDelete, id),
  },
  sessions: {
    list: (input) => ipcRenderer.invoke(IpcChannels.sessionsList, input),
    createProgram: (input) => ipcRenderer.invoke(IpcChannels.sessionsCreateProgram, input),
    update: (input) => ipcRenderer.invoke(IpcChannels.sessionsUpdate, input),
    delete: (id) => ipcRenderer.invoke(IpcChannels.sessionsDelete, id),
  },
  payments: {
    list: () => ipcRenderer.invoke(IpcChannels.paymentsList),
    summary: () => ipcRenderer.invoke(IpcChannels.paymentsSummary),
    create: (input) => ipcRenderer.invoke(IpcChannels.paymentsCreate, input),
    update: (input) => ipcRenderer.invoke(IpcChannels.paymentsUpdate, input),
    refund: (input) => ipcRenderer.invoke(IpcChannels.paymentsRefund, input),
    delete: (id) => ipcRenderer.invoke(IpcChannels.paymentsDelete, id),
  },
  appointments: {
    list: (input) => ipcRenderer.invoke(IpcChannels.appointmentsList, input),
    create: (input) => ipcRenderer.invoke(IpcChannels.appointmentsCreate, input),
    update: (input) => ipcRenderer.invoke(IpcChannels.appointmentsUpdate, input),
    callNext: (date) => ipcRenderer.invoke(IpcChannels.appointmentsCallNext, date),
  },
  clinical: {
    addVital: (input) => ipcRenderer.invoke(IpcChannels.clinicalVital, input),
    saveConsultation: (input) => ipcRenderer.invoke(IpcChannels.clinicalConsultation, input),
    saveCertificate: (input) => ipcRenderer.invoke(IpcChannels.clinicalCertificate, input),
    getClinic: () => ipcRenderer.invoke(IpcChannels.clinicalClinicGet),
    saveClinic: (input) => ipcRenderer.invoke(IpcChannels.clinicalClinicSave, input),
  },
  dashboard: {
    get: () => ipcRenderer.invoke(IpcChannels.dashboardGet),
  },
  reports: {
    get: (input) => ipcRenderer.invoke(IpcChannels.reportsGet, input),
  },
  backup: {
    create: () => ipcRenderer.invoke(IpcChannels.backupCreate),
    exportAll: () => ipcRenderer.invoke(IpcChannels.backupExport),
    restore: () => ipcRenderer.invoke(IpcChannels.backupRestore),
  },
}

contextBridge.exposeInMainWorld('cabinet', cabinetApi)
