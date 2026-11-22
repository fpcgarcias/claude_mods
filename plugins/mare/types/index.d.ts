export type RateWindow = { pct: number; resetsAt: string | null }

export type Snap = {
  repo: string
  branch: string | null
  model: string
  ctx: number | null
  five: RateWindow | null
  week: RateWindow | null
}

declare module 'claude-code' {
  interface PluginState {
    mare: { snap: Snap | null }
  }
}
