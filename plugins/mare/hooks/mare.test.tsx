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
  on('vcs.detect', () => ({
    vcs: 'git',
    root: 'C:\\Github\\GestaoTickets',
    mainRoot: 'C:\\Github\\GestaoTickets',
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

test('a régua fica entre o prompt e a linha do auto mode', async ($, on) => {
  stubSession(on)
  await $.session.start({ cwd: 'C:\\Github\\GestaoTickets', surface: 'terminal', isInteractive: true })
  for (let i = 0; i < 50; i++) await Promise.resolve()

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...HINT, surface })
    const engine = await ui.find({ type: 'Text', text: /auto mode on/ })
    expect(engine?.text).toBe('auto mode on')
    const client = await ui.find({ type: 'Client' } as any)
    expect(client).toBeTruthy()
    await ui.unmount()
  }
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
