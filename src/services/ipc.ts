import type { CabinetApi } from '@shared/api'
import { httpApi } from '@/services/http-api'

export function getCabinetApi(): CabinetApi {
  return window.cabinet ?? httpApi
}
