/// <reference types="vite/client" />

import type { CabinetApi } from '@shared/api'

declare global {
  interface Window {
    cabinet?: CabinetApi
  }
}

export {}
