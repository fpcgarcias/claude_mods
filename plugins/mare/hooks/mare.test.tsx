import { expect, test } from 'claude-code/testing'

const HINT = {
  plugin: 'mare',
  component: 'PromptHint',
  props: { isDraft: false, isWorking: true, hint: 'auto mode on (shift+tab to cycle)' },
} as const

const stubSession = (on: any) => {
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('clock.every', () => ({ value: {} }))
  on('session.root', () => ({ value: 'C:\\Github\\GestaoTickets' }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  // Devolve o próprio path pedido: vale em Windows e em macOS.
  on('vcs.detect', (_: unknown, e: any) => ({
    vcs: 'git',
    root: e.path,
    mainRoot: e.path,
    revision: 'abc',
    branch: 'main',
    defaultBranch: 'main',
    remote: null,
  }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { tokens: 84000, window: 200000, percent: 42 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 31, resetsAt: '2099-01-01T00:00:00Z' },
        { kind: 'seven_day', percentUsed: 93, resetsAt: '2099-01-03T00:00:00Z' },
      ],
    },
  }))
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>auto mode on</Text>
  })
}

const STATUS = {
  plugin: 'mare',
  component: 'StatusLine',
  props: { text: null, isManaged: false, isWorking: false, maxRows: 5, columns: 160 },
} as const

test('terminal: a régua fica no status line, acima da linha do auto mode', async ($, on) => {
  stubSession(on)
  await $.session.start({ cwd: 'C:\\Github\\GestaoTickets', surface: 'terminal', isInteractive: true })
  for (let i = 0; i < 50; i++) await Promise.resolve()

  const status = await $.ui.mount({ ...STATUS, surface: 'terminal' })
  expect((await status.find({ type: 'Text', text: 'GestaoTickets' }))?.text).toBe('GestaoTickets')
  expect(await status.find({ type: 'Text', text: /42%/ })).toBeTruthy()
  expect(await status.find({ type: 'Text', text: /Renova em/ })).toBeTruthy()
  await status.unmount()

  // A linha de dica fica só com o engine: nada de régua duplicada.
  const hint = await $.ui.mount({ ...HINT, surface: 'terminal' })
  expect((await hint.find({ type: 'Text', text: /auto mode on/ }))?.text).toBe('auto mode on')
  expect(await hint.find({ type: 'Client' } as any)).toBeFalsy()
  await hint.unmount()
})

test('desktop: a régua animada continua na linha de dica', async ($, on) => {
  stubSession(on)
  await $.session.start({ cwd: 'C:\\Github\\GestaoTickets', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 50; i++) await Promise.resolve()

  const ui = await $.ui.mount({ ...HINT, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /auto mode on/ }))?.text).toBe('auto mode on')
  expect(await ui.find({ type: 'Client' } as any)).toBeTruthy()
  await ui.unmount()
})

test('sem leitura ainda, só a linha do engine', async ($, on) => {
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>auto mode on</Text>
  })
  const ui = await $.ui.mount({ ...HINT, surface: 'terminal' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('auto mode on')
  await ui.unmount()
})
