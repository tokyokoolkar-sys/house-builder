// v36 E2 review (SPEC v36 rule 14): a screen's face is laid out once for the whole line and drawn segment by segment;
// its cut copies (at a joint, or at the band's or the face's edge) are counted once and capped over the whole line, and
// the card counts them as they are drawn.
import { act } from 'react'
import { InstancedMesh } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID, PATTERN_CUT_MAX } from '../../../core/constants'
import { emptyDoc } from '../../../core/doc'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { useHouse } from '../../../core/store'
import type { FacadePattern, Railing, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { countWarnings, patternCounts } from '../../facade/card/patternFace'
import { presetNamed } from '../../facade/card/presets'
import { cutPlan } from '../../facade/pattern/cutCopies'
import { drawnCopies } from '../../facade/pattern/patternDraw'
import { placeCopies } from '../../facade/pattern/placeCopies'
import { windowed, windowedLayout } from '../../facade/pattern/windowLayout'
import { mountScene } from '../../walls/testRig'
import { RailingMeshes } from '../RailingMeshes'
import { screenFace, screenFacade, screenSegments } from './screenFace'

/** placeCopies, counted: how often a face is laid out. */
const laid = vi.hoisted(() => ({ count: 0 }))
vi.mock('../../facade/pattern/placeCopies', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../facade/pattern/placeCopies')>()
  return { ...real, placeCopies: (...args: Parameters<typeof real.placeCopies>) => (laid.count++, real.placeCopies(...args)) }
})
vi.mock('@react-three/drei', () => ({ Html: () => null }))

const L_NODES = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }]
const screen = (over: Partial<Railing> = {}): Railing => ({ id: 's', levelId: GROUND_LEVEL_ID, nodes: L_NODES, kind: 'screen', height: 2.4, finish: DEFAULT_FINISH.steel(), facade: screenFacade(), ...over })
const withPattern = (railing: Railing, change: (p: FacadePattern) => FacadePattern): Railing => ({ ...railing, facade: { ...railing.facade!, pattern: change(structuredClone(railing.facade!.pattern!)) } })
const windowsOf = (nodes: readonly Vec2[]) => screenSegments(nodes).map((s) => ({ x0: s.s0, x1: s.s1 }))
/** A zigzag of `n` segments, each 0.5 m long, none in line with the next. */
const zigzag = (n: number, step = 0.4, rise = 0.3): Vec2[] => Array.from({ length: n + 1 }, (_, i) => ({ x: i * step, z: (i % 2) * rise }))

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: GROUND_LEVEL_ID })
})

describe('the cut copies of a screen, counted and capped over its whole line', () => {
  it('the card counts the copies cut at a joint, each once (the reviewer’s case: it said “cut 0”)', () => {
    // Slats made 0.23 m wide: a copy crosses the joint at 3 m.
    const r = withPattern(screen(), (p) => ({ ...p, cell: { ...p.cell, w: 0.23, parts: [{ ...p.cell.parts[0], sx: 0.23 }] } }))
    const pattern = r.facade!.pattern!
    const face = screenFace(r)
    const windows = windowsOf(r.nodes)
    // As the face's own edges judge it, nothing is cut.
    expect(patternCounts(pattern, face).clipped).toBe(0)
    // As it is drawn, segment by segment: the copy over the joint is cut on each side, two pieces of one copy.
    const pieces = windows.reduce((n, w) => n + cutPlan(drawnCopies(windowed(pattern, face, w), face, placeCopies(pattern, face))).cut.length, 0)
    expect(pieces).toBe(2)
    const counts = patternCounts(pattern, face, windows)
    expect(counts.clipped).toBe(1)
    expect(counts.copies).toBe(patternCounts(pattern, face).copies)
    const layout = windowedLayout(pattern, face, windows)
    expect(layout.windows.map((w) => w.cut.length)).toEqual([1, 1])
  })

  it('past PATTERN_CUT_MAX copies cut over the whole line, only the layout’s first are cut, on every segment; the card warns', () => {
    // 26 segments, a joint every 0.5 m, 120 rows: about 3 000 copies cut at joints.
    const nodes = zigzag(26)
    const r = withPattern(screen({ nodes, height: 6 }), (p) => ({ ...p, rules: [], jointX: 0, jointY: 0, cell: { ...p.cell, w: 0.3, h: 0.05, parts: [{ ...p.cell.parts[0], sx: 0.3, sy: 0.05, y: 0 }] } }))
    const pattern = r.facade!.pattern!
    const face = screenFace(r)
    const windows = windowsOf(nodes)
    expect(windows).toHaveLength(26)
    // Capped one segment at a time (as before), the line drew far more than the cap.
    const perWindow = windows.reduce((n, w) => n + cutPlan(drawnCopies(windowed(pattern, face, w), face, placeCopies(pattern, face))).cut.length, 0)
    expect(perWindow).toBeGreaterThan(PATTERN_CUT_MAX)
    const layout = windowedLayout(pattern, face, windows)
    expect(layout.clipped).toBeGreaterThan(PATTERN_CUT_MAX)
    const cutAt = new Set(layout.windows.flatMap((w) => w.cut.map((copy) => (copy as typeof copy & { at: number }).at)))
    expect(cutAt.size).toBe(PATTERN_CUT_MAX)
    // The first in the layout's order, as a wall's face cuts its first.
    const clippedAt = [...new Set(layout.windows.flatMap((w) => w.copies.filter((c) => c.clipped).map((c) => (c as typeof c & { at: number }).at)))].sort((a, b) => a - b)
    expect([...cutAt].sort((a, b) => a - b)).toEqual(clippedAt.slice(0, PATTERN_CUT_MAX))
    // A copy left uncut is drawn nowhere (no whole copy crosses a joint), and one cut is cut on each segment it reaches.
    for (const w of layout.windows) for (const copy of w.copies.filter((c) => c.clipped)) expect(w.cut.includes(copy)).toBe(cutAt.has((copy as typeof copy & { at: number }).at))
    const counts = patternCounts(pattern, face, windows)
    expect(counts.clipped).toBe(layout.clipped)
    expect(countWarnings(counts)).toContain(`Only ${PATTERN_CUT_MAX.toLocaleString('en').replace(',', ' ')} cut copies are drawn`)
  })
})

describe('a screen is laid out once (v36 E2 review)', () => {
  /** Wave on a 10-segment zigzag 6 m high, about 20 000 copies. */
  const big = (jointX?: number) => {
    const preset = presetNamed('Wave')
    if (!preset || !('make' in preset)) throw new Error('no Wave')
    const nodes = Array.from({ length: 11 }, (_, i) => ({ x: i * 5.2, z: (i % 2) * 1.2 }))
    const facade = preset.make()
    if (jointX !== undefined) facade.pattern!.jointX = jointX
    return screen({ nodes, height: 6, facade })
  }

  it('lays the face out once for the whole line and hands each segment its window, against once per segment before', () => {
    const windows = windowsOf(big().nodes)
    expect(windows).toHaveLength(10)
    // Each run a new edit (a joint changed), so nothing is kept from the last; the median of three of each.
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[1]
    const run = (edit: number) => {
      const r = big(0.01 + edit / 1000)
      const pattern = r.facade!.pattern!
      const face = screenFace(r)
      // Before: every segment laid the whole line out, and judged every copy.
      laid.count = 0
      let start = performance.now()
      const before = windows.map((w) => drawnCopies(windowed(pattern, face, w), face, placeCopies(pattern, face)))
      const beforeMs = performance.now() - start
      const beforeLaid = laid.count
      // After: one layout, each window judging the copies that can reach it.
      laid.count = 0
      start = performance.now()
      const after = windowedLayout(pattern, face, windows)
      return { before, beforeMs, beforeLaid, after, afterMs: performance.now() - start, afterLaid: laid.count, copies: placeCopies(pattern, face).length }
    }
    const runs = [1, 2, 3].map(run)
    const { before, after, copies, beforeLaid, afterLaid } = runs[0]
    console.log(`screen layout per edit, ${copies} copies on 10 segments: before ${beforeLaid} layouts, ${median(runs.map((r) => r.beforeMs)).toFixed(1)} ms; after ${afterLaid} layout, ${median(runs.map((r) => r.afterMs)).toFixed(1)} ms (medians of 3)`)
    expect(copies).toBeGreaterThan(18000)
    expect(copies).toBeLessThan(20000)
    expect(beforeLaid).toBe(10)
    expect(afterLaid).toBe(1)
    // The same copies, drawn the same way, segment by segment.
    expect(after.windows.map((w) => w.copies.map(({ x, y, clipped }) => [x, y, clipped]))).toEqual(before.map((list) => list.map(({ x, y, clipped }) => [x, y, clipped])))
  })

  it('the drawn screen lays its face out once when shown, and once per edit', async () => {
    useHouse.getState().load({ ...emptyDoc(), railings: { s: big(0.021) } })
    laid.count = 0
    const rig = await mountScene(<RailingMeshes />)
    expect(laid.count).toBe(1)
    expect(rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name.startsWith('screen:s:')).length).toBeGreaterThan(0)
    laid.count = 0
    await act(async () => {
      useHouse.getState().commit('Facade joint across', (draft) => void (draft.railings.s.facade!.pattern!.jointX = 0.022))
    })
    expect(laid.count).toBe(1)
    await rig.unmount()
  })
})
