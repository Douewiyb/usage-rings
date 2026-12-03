import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMeasureInput, Timer } from 'claude-code'

import type { Limit, Snapshot } from '../types'

const snapshot = atom({ plugin: 'usage-rings', key: 'snapshot' } as const, null)
const hitRate = atom({ plugin: 'usage-rings', key: 'hitRate' } as const, null)
const now = atom({ plugin: 'usage-rings', key: 'now' } as const, 0)

const TTL_MS = { '5m': 5 * 60_000, '1h': 60 * 60_000 } as const

// ── Turning the engine's figures into what the rings draw ─────────────────

function toSnapshot(u: Omit<SessionMeasureInput, 'changed'>): Snapshot {
  const limit = (kind: string): Limit | undefined => {
    const w = u.rateLimits.find(r => r.kind === kind)
    return w && { percent: w.percentUsed, resetsAt: w.resetsAt }
  }
  const cache = u.promptCache
  return {
    contextTokens: u.context.tokens,
    contextWindow: u.context.window,
    contextPercent: u.context.percent,
    fiveHour: limit('five_hour'),
    weekly: limit('seven_day'),
    cacheExpiresAt: cache?.isWarm ? cache.expiresAt : undefined,
    cacheTtlMs: cache ? TTL_MS[cache.ttl] : undefined,
  }
}

/** Green / yellow / red. For "higher is better" rings the scale flips. */
function ringColor(percent: number, higherIsBetter = false): string {
  const used = higherIsBetter ? 100 - percent : percent
  if (used > 85) return '#e5484d'
  if (used >= 60) return '#e5b400'
  return '#30a46c'
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${+(n / 1_000).toFixed(1)}k`
  return `${n}`
}

function ringSvg(percent: number, color: string): string {
  const size = 22
  const stroke = 3
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const filled = (Math.max(0, Math.min(100, percent)) / 100) * c
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#8884" stroke-width="${stroke}"/>` +
    `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" ` +
    `stroke-linecap="round" stroke-dasharray="${filled} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` +
    `</svg>`
  )
}

/** The terminal has no SVG: a quarter-step circle glyph stands in. */
function ringGlyph(percent: number): string {
  const glyphs = ['○', '◔', '◑', '◕', '●']
  return glyphs[Math.round((Math.max(0, Math.min(100, percent)) / 100) * 4)] ?? '○'
}

// ── Keeping the figures fresh ─────────────────────────────────────────────

let ticking: Timer | undefined

async function record($: EngineInterface, u: Omit<SessionMeasureInput, 'changed'>) {
  const snap = toSnapshot(u)
  await update($, snapshot, () => snap)
  const t0 = await $.clock.now()
  await update($, now, () => t0)
  // While the cache is warm, tick so its "time left" ring drains.
  if (snap.cacheExpiresAt !== undefined && !ticking) {
    const timer = $.clock.every(10_000, async () => {
      const t = await $.clock.now()
      await update($, now, () => t)
      const s = await read($, snapshot)
      if (!s?.cacheExpiresAt || t >= s.cacheExpiresAt) {
        timer.cancel()
        ticking = undefined
      }
    })
    ticking = timer
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await record($, await $.session.usage())
    return result
  })

  on('session.measure', async ($, e, next) => {
    await record($, e)
    return next(e)
  })

  // Cache hit rate: the share of the last request's input read from the cache.
  on('turn.step', async function* ($, e, next) {
    const result = yield* next(e)
    const u = result.usage
    if (u) {
      const total = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
      if (total > 0) await update($, hitRate, () => (u.cache_read_input_tokens / total) * 100)
    }
    return result
  })

  // ── Drawing the band above the prompt ───────────────────────────────────

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const snap = await read($, snapshot)
    if (e.props.hasSurvey || !snap) return next(e)

    const hit = await read($, hitRate)
    const t = await read($, now)
    // No cache reading yet: no ring. A cache that has expired reads 0%.
    const cacheLeft =
      snap.cacheTtlMs === undefined
        ? undefined
        : snap.cacheExpiresAt === undefined
          ? 0
          : Math.max(0, Math.min(100, ((snap.cacheExpiresAt - t) / snap.cacheTtlMs) * 100))

    type Ring = { key: string; label: string; percent?: number; detail?: string; higherIsBetter?: boolean }
    const all: Ring[] = [
      {
        key: 'context',
        label: 'Context',
        percent: snap.contextPercent,
        detail:
          snap.contextTokens !== undefined
            ? `(${formatTokens(snap.contextTokens)}/${formatTokens(snap.contextWindow)})`
            : undefined,
      },
      { key: 'five', label: '5h', percent: snap.fiveHour?.percent },
      { key: 'week', label: 'Weekly', percent: snap.weekly?.percent },
      { key: 'hit', label: 'Cache hit', percent: hit ?? undefined, higherIsBetter: true },
      { key: 'ttl', label: 'Cache left', percent: cacheLeft, higherIsBetter: true },
    ]
    // A ring with no reading is left out: off a subscription plan there are
    // no 5h or weekly figures, and nothing at all before the first reply.
    const rings = all.filter((r): r is Ring & { percent: number } => r.percent !== undefined)
    if (rings.length === 0) return next(e)

    const ui = $.ui.resolve(e)
    const { Box, Text } = ui

    return (
      <Box flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
        {rings.map(r => {
          const pct = r.percent
          const color = ringColor(pct, r.higherIsBetter)
          const value = `${Math.round(pct)}%`
          return (
            <Box key={r.key} flexDirection="row" alignItems="center" columnGap={1}>
              {e.surface === 'terminal' || !('Svg' in ui) ? (
                <Text color={color}>{ringGlyph(pct)}</Text>
              ) : (
                <ui.Svg source={ringSvg(pct, color)} alt={`${r.label} ${value}`} width={22} height={22} />
              )}
              <Text dimColor>{r.label}</Text>
              <Text color={color}>{value}</Text>
              {r.detail ? <Text dimColor>{r.detail}</Text> : null}
            </Box>
          )
        })}
      </Box>
    )
  })
}
