import type { HealthStatus } from '@shared/ipc'
import { getPrisma } from '../database/registry'
import { AppError } from '../errors'

export async function getHealthStatus(): Promise<HealthStatus> {
  try {
    const patientCount = await getPrisma().patient.count()

    return {
      appName: 'Cabinet Médical',
      database: 'connected',
      patientCount,
    }
  } catch (error) {
    console.error('[db] health', error)
    throw new AppError('Impossible de communiquer avec la base de données.')
  }
}
