export type Limit = { percent: number; resetsAt?: string }

export type Snapshot = {
  contextTokens?: number
  contextWindow: number
  contextPercent?: number
  fiveHour?: Limit
  weekly?: Limit
  cacheExpiresAt?: number
  cacheTtlMs?: number
}

declare module 'claude-code' {
  interface PluginState {
    'usage-rings': {
      snapshot: Snapshot | null
      hitRate: number | null
      now: number
    }
  }
}
