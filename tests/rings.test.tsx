import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import type { Snapshot } from '../types'

const BAND = {
  plugin: 'usage-rings',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

type Seed = { snapshot: Snapshot | null; hitRate: number | null; now: number }

// Answers the mod's state reads with the seeded values, as a session would
// after a few replies.
function seed(on: Parameters<TestBody>[1], values: Seed) {
  on('state.get', (_, e) => {
    const value = values[e.key as keyof Seed]
    return { value: { value, version: 1 } }
  })
}

const FULL: Snapshot = {
  contextTokens: 84_100,
  contextWindow: 200_000,
  contextPercent: 42,
  fiveHour: { percent: 21 },
  weekly: { percent: 90 },
  cacheExpiresAt: 150_000,
  cacheTtlMs: 300_000,
}

test('every ring shows its percentage, on every surface', async ($, on) => {
  seed(on, { snapshot: FULL, hitRate: 96.4, now: 0 })

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    for (const label of ['Context', '5h', 'Weekly', 'Cache hit', 'Cache left']) {
      expect(await ui.find({ type: 'Text', text: label })).toBeDefined()
    }
    expect(await ui.find({ type: 'Text', text: '42%' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '(84.1k/200k)' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '96%' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '50%' })).toBeDefined() // cache left
    await ui.unmount()
  }
})

test('the terminal draws glyphs, the desktop draws SVG rings', async ($, on) => {
  seed(on, { snapshot: FULL, hitRate: 96.4, now: 0 })

  const term = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await term.find({ type: 'Svg' })).toBeUndefined()
  expect(await term.find({ type: 'Text', text: /^[○◔◑◕●]$/ })).toBeDefined()
  await term.unmount()

  const desk = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await desk.findAll({ type: 'Svg' })).length).toBe(5)
  await desk.unmount()
})

test('before the first reply, rings with no reading are left out', async ($, on) => {
  // A fresh session off a subscription plan: only the window size is known.
  seed(on, { snapshot: { contextWindow: 200_000 }, hitRate: null, now: 0 })
  // With no ring to draw, the mod leaves the band to the engine; this stands in.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'engine' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Cache left' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '5h' })).toBeUndefined()
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  await ui.unmount()
})

test('an expired cache reads 0%, not blank', async ($, on) => {
  seed(on, {
    snapshot: { contextWindow: 200_000, cacheTtlMs: 300_000 },
    hitRate: 80,
    now: 1_000_000,
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Cache left' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '0%' })).toBeDefined()
  await ui.unmount()
})
