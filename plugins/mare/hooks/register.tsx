import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Snap, RateWindow } from '../types'

// Valor da sessao: some com a sessao, nada de versao antiga para recusar.
const snap = atom({ plugin: "mare", key: "snap" } as const, null)

const baseName = (path: string) =>
  path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path

// "claude-opus-5-5" -> "Opus 5.5"; qualquer outra coisa passa como veio.
const prettyModel = (raw: string) => {
  const m = /claude-([a-z]+)-(\d+)-(\d+)/i.exec(raw)
  if (!m || !m[1]) return raw.replace(/\s*\(.*\)$/, '').trim()
  return `${m[1].charAt(0).toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}`
}

const pickWindow = (
  limits: readonly { kind: string; percentUsed: number; resetsAt?: string }[],
  kind: string,
): RateWindow | null => {
  const w = limits.find(l => l.kind === kind)
  return w ? { pct: w.percentUsed, resetsAt: w.resetsAt ?? null } : null
}

const gather = async ($: EngineInterface): Promise<Snap> => {
  const root = await $.session.root()
  const [usage, model, copy] = await Promise.all([
    $.session.usage(),
    $.session.model().catch(() => ''),
    $.vcs.detect({ path: root }).catch(() => null),
  ])

  return {
    repo: baseName(copy?.mainRoot ?? copy?.root ?? root),
    branch: copy?.branch ?? null,
    model: prettyModel(model),
    ctx: usage.context.percent ?? null,
    five: pickWindow(usage.rateLimits, 'five_hour'),
    week: pickWindow(usage.rateLimits, 'seven_day'),
  }
}

const refresh = async ($: EngineInterface) => {
  try {
    const next = await gather($)
    await update($, snap, () => next)
  } catch {
    // Uma leitura que falhou deixa a régua como estava.
  }
}

// Mesma paleta e mesmas regras do gauge.tsx, sem animação: o StatusLine do
// terminal só aceita Box, Text e Link, não o Client.
const TIDE = '#5EC2B7'
const SAND = '#E3B65B'
const DUSK = '#F0884A'
const CORAL = '#FF5468'
const TRACK = '#22313A'
const BRANCH = '#9AA8FF'
const EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉']

const level = (pct: number) =>
  pct >= 90 ? CORAL : pct >= 80 ? DUSK : pct >= 60 ? SAND : TIDE

const resetClock = (iso: string | null) => {
  if (!iso) return ''
  const at = new Date(iso)
  if (!Number.isFinite(at.getTime()) || at.getTime() <= Date.now()) return ''
  const hh = String(at.getHours()).padStart(2, '0')
  const mm = String(at.getMinutes()).padStart(2, '0')
  return `Renova às ${hh}:${mm}`
}

const resetIn = (iso: string | null) => {
  if (!iso) return ''
  const ms = Date.parse(iso) - Date.now()
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const min = Math.round(ms / 60_000)
  if (min < 60) return `Renova em ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `Renova em ${h}h${String(min % 60).padStart(2, '0')}`
  const d = Math.round(h / 24)
  return `Renova em ${d} ${d === 1 ? 'dia' : 'dias'}`
}

const staticRuler = (els: Record<string, any>, data: Snap, cols: number) => {
  const { Box, Text } = els
  const showReset = cols >= 118
  const showRepo = cols >= 72
  const barW = cols >= 100 ? 10 : cols >= 80 ? 7 : 5

  const bar = (pct: number) => {
    const color = level(pct)
    const eighths = Math.max(0, Math.min(barW * 8, Math.round((pct / 100) * barW * 8)))
    const full = Math.floor(eighths / 8)
    const part = eighths % 8
    const filled = '█'.repeat(full)
    const edge = part > 0 && full < barW ? EIGHTHS[part] : ''
    const empty = ' '.repeat(barW - full - (edge ? 1 : 0))
    return (
      <Box>
        {filled ? <Text color={color} backgroundColor={TRACK}>{filled}</Text> : null}
        {edge ? <Text color={color} backgroundColor={TRACK}>{edge}</Text> : null}
        {empty ? <Text backgroundColor={TRACK}>{empty}</Text> : null}
      </Box>
    )
  }

  const meter = (label: string, pct: number | null | undefined, reset: string) => {
    if (pct == null) {
      return (
        <Box flexShrink={0}>
          <Text dimColor>{label} —</Text>
        </Box>
      )
    }
    const color = level(pct)
    return (
      <Box flexShrink={0} gap={1}>
        <Text dimColor>{label}</Text>
        {bar(pct)}
        <Text color={color} bold={pct >= 90}>
          {String(Math.round(pct)).padStart(3, ' ')}%
        </Text>
        {showReset && reset ? <Text dimColor>{reset}</Text> : null}
      </Box>
    )
  }

  const groups: any[] = []
  if (showRepo) {
    groups.push(
      <Box flexShrink={0} gap={1}>
        <Text bold>{data.repo}</Text>
        {data.branch ? <Text color={BRANCH}>{data.branch}</Text> : null}
      </Box>,
    )
  }
  groups.push(
    <Box flexShrink={0}>
      <Text>{data.model}</Text>
    </Box>,
  )
  groups.push(meter('Contexto', data.ctx, ''))
  groups.push(meter('5h', data.five?.pct, resetClock(data.five?.resetsAt ?? null)))
  groups.push(meter('Semana', data.week?.pct, resetIn(data.week?.resetsAt ?? null)))

  const row: any[] = []
  groups.forEach((g, i) => {
    if (i > 0) row.push(<Text dimColor>|</Text>)
    row.push(g)
  })
  return (
    <Box flexDirection="row" gap={1}>
      {row}
    </Box>
  )
}

export const register: Register = on => {
  // Terminal: a régua vai no lugar do status line, logo acima da linha do
  // "auto mode on" (que é a própria linha de dica, o PromptHint).
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const engineLine = await next(e)
    if (e.props.maxRows < 1) return engineLine
    const data = await read($, snap)
    if (!data) return engineLine
    const els = $.ui.resolve(e) as Record<string, any>
    const { Box } = els
    return (
      <Box flexDirection="column">
        {staticRuler(els, data, e.props.columns)}
        {engineLine}
      </Box>
    )
  })

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    void refresh($)
    // Branch e modelo mudam por fora (git checkout, /model): olha de novo às vezes.
    $.clock.every(20_000, () => void refresh($))
    return started
  })

  on('session.measure', async ($, e, next) => {
    const done = await next(e)
    void refresh($)
    return done
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    void refresh($)
    return done
  })

  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    const engineLine = await next(e)
    // No terminal quem desenha é o StatusLine, acima desta linha.
    if (e.surface === 'terminal') return engineLine
    const data = await read($, snap)
    if (!data) return engineLine

    const els = $.ui.resolve(e) as Record<string, any>
    const { Box, Text } = els
    const isWorking = e.props.isWorking

    // Terminal e Desktop desenham o Client, que anima sozinho no relógio da tela.
    if (els.Client) {
      const { Client } = els
      return (
        <Box flexDirection="column">
          <Client
            key="mare"
            module="./gauge.tsx"
            props={{ ...data, isWorking }}
            width="100%"
            height={1}
          />
          {engineLine}
        </Box>
      )
    }

    // Sem Client: a mesma linha, parada.
    const pct = (n: number | null | undefined) =>
      n == null ? '—' : `${Math.round(n)}%`
    return (
      <Box flexDirection="column">
        <Text dimColor>
          {data.repo} {data.branch ?? ''} | {data.model} | Contexto {pct(data.ctx)}{' '}
          | 5h {pct(data.five?.pct)} | Semana {pct(data.week?.pct)}
        </Text>
        {engineLine}
      </Box>
    )
  })
}
