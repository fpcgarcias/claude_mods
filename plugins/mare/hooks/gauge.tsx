import type { ClientModule, ClientSurface } from 'claude-code'

import type { Snap } from '../types'

type Props = Snap & { isWorking: boolean }

type State = {
  t: number
  shown: { ctx: number; five: number; week: number }
}

// Paleta de maré: água, areia, laranja de fim de tarde, coral de alerta.
const TIDE = '#5EC2B7'
const SAND = '#E3B65B'
const DUSK = '#F0884A'
const CORAL = '#FF5468'
const TRACK = '#22313A'
const BRANCH = '#9AA8FF'

const level = (pct: number) =>
  pct >= 90 ? CORAL : pct >= 80 ? DUSK : pct >= 60 ? SAND : TIDE

// Clareia ou escurece um hex: amount > 0 vai para o branco, < 0 para o preto.
const shade = (hex: string, amount: number) => {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) =>
    Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount))
  const r = mix((n >> 16) & 255)
  const g = mix((n >> 8) & 255)
  const b = mix(n & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

const EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉']

// Janela de 5h: o horário em que renova, no fuso do computador ("Renova às 14:20").
const resetClock = (iso: string | null) => {
  if (!iso) return ''
  const at = new Date(iso)
  if (!Number.isFinite(at.getTime()) || at.getTime() <= Date.now()) return ''
  const hh = String(at.getHours()).padStart(2, '0')
  const mm = String(at.getMinutes()).padStart(2, '0')
  return `Renova às ${hh}:${mm}`
}

// Janela semanal: quanto falta ("Renova em 3 dias", "Renova em 5h10").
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

const FRAME_MS = 90

// O timer lê o alvo da última renderização, não o da primeira.
let latestTarget: { ctx: number; five: number; week: number } | null = null

const Gauge: ClientModule<any, State> = (raw, surface: ClientSurface<State>) => {
  const p = raw as Props
  const { Box, Text } = surface.elements as Record<string, any>

  const target = {
    ctx: p.ctx ?? 0,
    five: p.five?.pct ?? 0,
    week: p.week?.pct ?? 0,
  }

  if (surface.state === undefined) {
    surface.setState({ t: 0, shown: { ctx: 0, five: 0, week: 0 } })
    surface.every(FRAME_MS, () => {
      const s = surface.state
      if (!s) return
      // Cada número nada até o valor novo, em vez de pular.
      const ease = (from: number, to: number) =>
        Math.abs(to - from) < 0.05 ? to : from + (to - from) * 0.16
      const live = latestTarget ?? target
      surface.setState({
        t: s.t + 1,
        shown: {
          ctx: ease(s.shown.ctx, live.ctx),
          five: ease(s.shown.five, live.five),
          week: ease(s.shown.week, live.week),
        },
      })
    })
  }
  // O timer lê o alvo da última renderização, não o da primeira.
  latestTarget = target

  const s = surface.state ?? { t: 0, shown: target }
  const t = s.t
  const cols = surface.columns || 120

  // Quanto menos espaço, menos coisa: primeiro somem as datas, depois o repo.
  const showReset = cols >= 118
  const showRepo = cols >= 72
  const barW = cols >= 100 ? 10 : cols >= 80 ? 7 : 5

  const bar = (shownPct: number, targetPct: number, phase: number) => {
    const color = level(targetPct)
    const critical = targetPct >= 90
    // No vermelho a régua inteira respira.
    const pulse = critical ? (Math.sin(t / 3) + 1) / 2 : 0
    const base = critical ? shade(color, -0.35 + pulse * 0.45) : color

    // A borda da água balança um oitavo para cá e para lá.
    const lap = shownPct > 0.5 && shownPct < 99.5 ? Math.sin(t / 4 + phase) : 0
    const eighths = Math.max(
      0,
      Math.min(barW * 8, Math.round((shownPct / 100) * barW * 8 + lap)),
    )
    const full = Math.floor(eighths / 8)
    const part = eighths % 8

    // Um brilho percorre a parte cheia; corre mais com o Claude trabalhando.
    const speed = p.isWorking ? 0.9 : 0.22
    const span = barW + 6
    const glint = ((t * speed + phase * 3) % span) - 3

    const cells: any[] = []
    for (let i = 0; i < barW; i++) {
      if (i < full) {
        const d = Math.abs(i - glint)
        const lift = d < 1 ? 0.55 : d < 2 ? 0.25 : 0
        cells.push(
          <Text color={lift ? shade(base, lift) : base} backgroundColor={TRACK}>
            █
          </Text>,
        )
      } else if (i === full && part > 0) {
        cells.push(
          <Text color={base} backgroundColor={TRACK}>
            {EIGHTHS[part]}
          </Text>,
        )
      } else {
        cells.push(<Text backgroundColor={TRACK}> </Text>)
      }
    }
    return cells
  }

  const meter = (
    label: string,
    has: boolean,
    shownPct: number,
    targetPct: number,
    phase: number,
    reset: string,
  ) => {
    if (!has) {
      return (
        <Box flexShrink={0}>
          <Text dimColor>{label} —</Text>
        </Box>
      )
    }
    const color = level(targetPct)
    const critical = targetPct >= 90
    const blinkOn = !critical || Math.floor(t / 6) % 2 === 0
    return (
      <Box flexShrink={0} gap={1}>
        <Text dimColor>{label}</Text>
        <Box>{bar(shownPct, targetPct, phase)}</Box>
        <Text color={color} weight={critical && blinkOn ? 'bold' : 'regular'}>
          {String(Math.round(shownPct)).padStart(3, ' ')}%
        </Text>
        {showReset && reset ? <Text dimColor>{reset}</Text> : null}
      </Box>
    )
  }

  const groups: any[] = []
  if (showRepo) {
    groups.push(
      <Box flexShrink={0} gap={1}>
        <Text weight="semibold">{p.repo}</Text>
        {p.branch ? <Text color={BRANCH}>{p.branch}</Text> : null}
      </Box>,
    )
  }
  groups.push(
    <Box flexShrink={0}>
      <Text>{p.model}</Text>
    </Box>,
  )
  groups.push(meter('Contexto', p.ctx != null, s.shown.ctx, target.ctx, 0, ''))
  groups.push(
    meter(
      '5h',
      p.five != null,
      s.shown.five,
      target.five,
      2.1,
      resetClock(p.five?.resetsAt ?? null),
    ),
  )
  groups.push(
    meter(
      'Semana',
      p.week != null,
      s.shown.week,
      target.week,
      4.2,
      resetIn(p.week?.resetsAt ?? null),
    ),
  )

  // Os grupos separados por um pipe discreto.
  const row: any[] = []
  groups.forEach((g, i) => {
    if (i > 0) row.push(<Text dimColor>|</Text>)
    row.push(g)
  })

  return (
    <Box flexDirection="row" gap={1} width="100%">
      {row}
    </Box>
  )
}

export default Gauge
