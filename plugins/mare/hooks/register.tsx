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

export const register: Register = on => {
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
