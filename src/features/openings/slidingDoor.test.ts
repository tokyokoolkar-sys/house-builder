// SPEC v57 rules 40 to 42: the sliding door's panels, rails and bars, and what it is handed down as.
import { describe, expect, it } from 'vitest'
import { FLOOR_Y, OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { extractGroup, insertClip } from '../../core/group'
import type { GlassUnit, HouseDoc, OpeningSpec } from '../../core/types'
import { arcLength } from '../walls/arc'
import { docWith } from '../walls/testDocs'
import { openingParts, openingSite, type OpeningPart } from './openingModel'
import { drawnParts, panelsOf } from './slidingDoor'

const spec = (width: number, height: number, across: number): OpeningSpec => ({ ...OPENING_PRESETS.windowSmall, fill: 'glass', style: 'modern', width, height, sill: 0, panes: { across, down: 1 } })
const siteOf = (thickness: number) => openingSite({ thickness, offset: 0 }, { depth: undefined })
const key = (values: number[]) => values.map((v) => v.toFixed(9)).join(' ')

describe('panelsOf', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    for (const hand of [1, -1] as const) {
      it(`lays ${count} panels from the opening's left to its right, all of one width (hand ${hand})`, () => {
        const { stile, panels } = panelsOf(count, -1.5, 1.5, hand)
        expect(panels).toHaveLength(count)
        expect(panels[0].x0).toBeCloseTo(-1.5, 9)
        expect(panels.at(-1)!.x1).toBeCloseTo(1.5, 9)
        const widths = panels.map((p) => p.x1 - p.x0)
        widths.forEach((w) => expect(w).toBeCloseTo(widths[0], 9))
        expect(stile).toBeLessThanOrEqual(0.08)
        panels.slice(1).forEach((p, i) => {
          const before = panels[i]
          const overlap = before.x1 - p.x0
          if (p.moves !== before.moves) expect(overlap).toBeCloseTo(stile, 9)
          else expect(p.x0 - before.x1).toBeCloseTo(0.003, 9)
        })
        const movers = panels.map((p, i) => (p.moves ? i : -1)).filter((i) => i >= 0)
        const expected = count === 1 ? [0] : count === 2 ? [hand === 1 ? 1 : 0] : count % 2 ? [0, count - 1] : [count / 2 - 1, count / 2]
        expect(movers).toEqual(expected)
        panels.forEach((p) => expect(p.pull === 0).toBe(!p.moves))
      })
    }
  }

  it('puts each pull on a moving panel\'s upright, with no panel of the other track in front of it', () => {
    for (let count = 1; count <= 6; count++) {
      const { stile, panels } = panelsOf(count, -1.5, 1.5, 1)
      for (const p of panels.filter((q) => q.pull !== 0)) {
        const x = p.pull === -1 ? p.x0 + stile / 2 : p.x1 - stile / 2
        for (const q of panels) if (q !== p && q.moves !== p.moves) expect(x < q.x0 || x > q.x1).toBe(true)
      }
    }
  })
})

describe('drawnParts', () => {
  const cases: [number, number, number, number][] = [
    [1.8, 2.1, 1, 0.05],
    [3, 2.6, 3, 0.1],
    [3.6, 2.6, 4, 0.15],
    [3, 2.6, 2, 0.3],
  ]
  for (const [width, height, across, thickness] of cases) {
    const units: (GlassUnit | undefined)[] = [undefined, { kind: 'thin' }, { kind: 'double' }, { kind: 'triple' }]
    for (const unit of units) {
      it(`keeps ${width} x ${height}, ${across} across, ${thickness} m wall (${unit?.kind ?? 'no unit'}) inside the hole and the frame's depth, but for the pull bars`, () => {
        const site = siteOf(thickness)
        const parts = drawnParts(spec(width, height, across), false, true, site, [], unit)
        for (const part of parts.filter((p) => !p.mesh)) {
          const [x, y, z] = part.position
          const [sx, sy, sz] = part.size
          expect(Math.abs(x) + sx / 2).toBeLessThanOrEqual(width / 2 + 1e-9)
          expect(y - sy / 2).toBeGreaterThanOrEqual(-height / 2 - 1e-9)
          expect(y + sy / 2).toBeLessThanOrEqual(height / 2 + 1e-9)
          expect(z - sz / 2).toBeGreaterThanOrEqual(site.frameZ - site.frameDepth / 2 - 1e-9)
          expect(z + sz / 2).toBeLessThanOrEqual(site.frameZ + site.frameDepth / 2 + 1e-9)
        }
        const glass = parts.filter((p) => p.unit)
        expect(new Set(glass.map((p) => p.unit!.paneKey)).size).toBe(glass.length)
      })
    }
  }

  it('keeps the panels of the two tracks apart', () => {
    const site = siteOf(0.15)
    const parts = drawnParts(spec(3, 2.6, 3), false, true, site)
    const d = Math.min(0.045, (site.frameDepth - 0.01) / 2)
    const spans = parts.filter((p) => p.material === 'frame' && Math.abs(p.size[2] - d) < 1e-9).map((p) => [p.position[2] - d / 2, p.position[2] + d / 2])
    const ahead = spans.filter(([a]) => a > site.frameZ)
    const behind = spans.filter(([, b]) => b < site.frameZ)
    expect(ahead.length + behind.length).toBe(spans.length)
    expect(Math.max(...behind.map(([, b]) => b))).toBeLessThan(Math.min(...ahead.map(([a]) => a)))
  })

  /** its pull bars, two and two (one on each face of a moving panel), from left to right */
  const barsOf = (parts: OpeningPart[]) => parts.filter((p) => p.mesh).sort((a, b) => a.position[0] - b.position[0])
  const railsOf = (parts: OpeningPart[]) => parts.filter((p) => p.material === 'steel' && !p.mesh)

  it.each([[2, false, 1], [2, true, 1], [3, false, 2], [3, true, 2], [4, false, 2], [5, true, 2]] as const)('%i panels (flip %s): %i move, on the face the door hangs on, the others behind them', (count, flip, moving) => {
    const site = siteOf(0.15)
    const parts = drawnParts(spec(4, 2.2, count), flip, true, site)
    const face = flip ? 1 : -1
    const bars = barsOf(parts)
    expect(bars).toHaveLength(2 * moving)
    // The middle of a panel's two bars is the panel's own middle.
    for (let i = 0; i < bars.length; i += 2) expect(((bars[i].position[2] + bars[i + 1].position[2]) / 2 - site.frameZ) * face).toBeGreaterThan(0.01)
    const panes = parts.filter((p) => p.material === 'glass')
    expect(panes).toHaveLength(count)
    expect(panes.filter((p) => (p.position[2] - site.frameZ) * face > 0)).toHaveLength(moving)
  })

  it('one panel moves in the middle of the frame, on one rail', () => {
    const site = siteOf(0.15)
    const parts = drawnParts(spec(1, 2.1, 1), false, true, site)
    expect(parts.filter((p) => p.material === 'glass').map((p) => p.position[2])).toEqual([site.frameZ])
    expect(railsOf(parts).map((p) => p.position[2])).toEqual([site.frameZ])
    expect(barsOf(parts)).toHaveLength(2)
  })

  it.each([[2, false, [0.87]], [2, true, [-0.87]], [3, false, [-0.87, 0.87]], [4, false, [-0.02, 0.02]]] as const)('%i panels (flip %s): a bar on both faces of each, a metre up, where it is pulled', (count, flip, at) => {
    // 1.8 m wide and 2.1 high, its frame 3 cm: the uprights are 18% of a panel's share, at most 8 cm.
    const bars = barsOf(drawnParts(spec(1.8, 2.1, count), flip, true, siteOf(0.15)))
    expect(bars.map((b) => b.side).sort()).toEqual([...at.map(() => -1), ...at.map(() => 1)])
    for (const bar of bars) expect(bar.position[1] + 2.1 / 2).toBeCloseTo(1, 9)
    const upright = Math.min(0.08, (0.18 * 1.74) / count) / 2
    // An end bar stands on the upright at the jamb, one in the middle on the upright beside the other panel's.
    const want = at.map((x) => (Math.abs(x) > 0.5 ? Math.sign(x) * (0.87 - upright) : Math.sign(x) * (0.0015 + upright)))
    expect(bars.filter((b) => b.side === 1).map((b) => b.position[0])).toEqual(want.map((x) => expect.closeTo(x, 9)))
  })

  it('a thin rail for each track lies on a flat sill, under its panels, and both stand clear of a drawn floor', () => {
    const site = siteOf(0.15)
    const parts = drawnParts(spec(3, 2.6, 3), false, true, site)
    const sill = parts.find((p) => p.material === 'frame' && Math.abs(p.position[1] - p.size[1] / 2 + 1.3) < 1e-9 && p.size[0] > 2)!
    expect(sill.size[1]).toBeCloseTo(0.024, 9)
    // Level with it, the two would flicker where the floor comes in under the door.
    expect(sill.size[1]).toBeGreaterThan(FLOOR_Y + 0.002)
    const rails = railsOf(parts)
    const tracks = [...new Set(parts.filter((p) => p.material === 'glass').map((p) => p.position[2]))]
    expect(rails.map((p) => p.position[2]).sort()).toEqual(tracks.sort())
    for (const rail of rails) {
      expect(rail.position[1] - rail.size[1] / 2).toBeCloseTo(-1.3 + 0.024, 9)
      expect(rail.size).toEqual([sill.size[0], 0.006, 0.006])
    }
  })

  it.each([1, 2, 3, 4])('mirrored with its wall, %i panels have their bars and still ones where a mirror shows them', (across) => {
    for (const flip of [false, true])
      for (const mirror of ['x', 'z'] as const) {
        const doc = docWith({ w: [0, 0, 5, 0] })
        doc.openings.o = { id: 'o', wallId: 'w', offset: 1.7, flip, frame: DEFAULT_FINISH.frame('modern'), leaf: DEFAULT_FINISH.leaf(), ...spec(across, 2.1, across) }
        const placed = insertClip(doc, extractGroup(doc, [{ kind: 'wall', id: 'w' }]).clip, { centre: { x: 0, z: 0 }, mirror }, { replace: true })
        if ('error' in placed) throw new Error(placed.error)
        // Where along the world's x its bars and its panes stand.
        const xs = (house: HouseDoc) => {
          const [[own], wall] = [Object.values(house.openings), house.walls.w]
          const parts = drawnParts(own, own.flip, true, siteOf(0.15))
          const ahead = (wall.b.x - wall.a.x) / arcLength(wall)
          const of = (list: OpeningPart[]) => list.map(({ position }) => wall.a.x + ahead * (own.offset + position[0]))
          return [of(barsOf(parts)), of(parts.filter(({ material }) => material === 'glass'))]
        }
        const seen = (list: number[]) => list.map((x) => (mirror === 'x' ? -x : x)).sort((a, b) => a - b).map((x) => expect.closeTo(x, 6))
        const [bars, panes] = xs(doc)
        const [mirroredBars, mirroredPanes] = xs(placed.doc)
        expect(mirroredBars.sort((a, b) => a - b), `flip ${flip}, across ${mirror}`).toEqual(seen(bars))
        expect(mirroredPanes.sort((a, b) => a - b)).toEqual(seen(panes))
      }
  })

  it('a panel too narrow for a bar has none', () => {
    const bars = (width: number) => barsOf(drawnParts(spec(width, 2.1, 9), false, true, siteOf(0.15))).length
    expect([bars(0.78), bars(1.8)]).toEqual([0, 4])
  })

  it('panes down are bars in every panel, and none stands upright', () => {
    const frames = (down: number) => drawnParts({ ...spec(1.8, 2.1, 2), panes: { across: 2, down } }, false, true, siteOf(0.15)).filter((p) => p.material === 'frame')
    const plain = new Set(frames(1).map((p) => key([...p.size, ...p.position])))
    const bars = frames(3).filter((p) => !plain.has(key([...p.size, ...p.position])))
    expect(bars).toHaveLength(2 * 2)
    for (const bar of bars) expect(bar.size[0]).toBeGreaterThan(10 * bar.size[1])
  })

  it('mirrors x and z when flipped', () => {
    const site = siteOf(0.15)
    const mirror = (p: OpeningPart) => key([-p.position[0], p.position[1], 2 * site.frameZ - p.position[2]])
    const plain = drawnParts(spec(3, 2.6, 4), false, true, site)
    const flipped = drawnParts(spec(3, 2.6, 4), true, true, site)
    expect(flipped.length).toBe(plain.length)
    // flipped is plain turned round: mirrored back, it is the plain one's places.
    expect(new Set(flipped.map(mirror))).toEqual(new Set(plain.map((p) => key(p.position))))
  })

  it('never throws for a height from 0.05 to 3 m, and no size is 0 or less', () => {
    const site = siteOf(0.15)
    for (let h = 0.05; h <= 3 + 1e-9; h += 0.05) {
      const parts = drawnParts(spec(1.8, h, 2), false, true, site)
      for (const part of parts) expect(part.size.every((v) => v > 0)).toBe(true)
    }
  })

  it('is exactly openingParts when it does not slide', () => {
    const site = siteOf(0.15)
    expect(drawnParts(spec(3, 2.6, 3), false, false, site)).toEqual(openingParts(spec(3, 2.6, 3), false, site))
  })
})
