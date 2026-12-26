// v26 (SPEC V16): the walker stands on the stair as StairParts draws it, so meets.ts takes the treads' and the landing's
// thicknesses from the stair module rather than keeping copies of its own.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bottomOf, levelBase, stairRise } from '../../core/levels'
import { stairPlan } from '../../core/stairs'
import type { HouseDoc, Stair } from '../../core/types'
import { LANDING_DEPTH, TREAD_THICKNESS, flightTreads, stairUndersides } from '../../features/stairs/stairGeometry'
import { at, house } from '../../features/voids/testDocs'
import { meetings } from './meets'

const u: Stair = { id: 's', levelId: 'ground', at: at(-2.3, -1), dir: 0, width: 0.9, finish: { kind: 'wood', color: '#be9060' }, kind: 'u', turn: 'right' }

function withStair(stair: Stair): HouseDoc {
  const doc = house()
  doc.stairs.s = stair
  return doc
}

describe("the walker's stair thicknesses are the drawn ones (SPEC V16)", () => {
  it('meets.ts imports TREAD_THICKNESS and LANDING_DEPTH from the stair module and keeps no copy of either', () => {
    const source = readFileSync(new URL('./meets.ts', import.meta.url), 'utf8')
    const imports = source.match(/import \{([^}]*)\} from '\.\.\/\.\.\/features\/stairs\/stairGeometry'/)
    expect(imports).not.toBeNull()
    const names = imports![1].split(',').map((name) => name.trim())
    expect(names).toEqual(expect.arrayContaining(['TREAD_THICKNESS', 'LANDING_DEPTH']))
    expect(source).not.toMatch(/const (TREAD_THICKNESS|LANDING_DEPTH)\b/)
  })

  it("a U stair's landing is a surface from its drawn underside to its top, and each tread TREAD_THICKNESS thick", () => {
    const doc = withStair(u)
    const plan = stairPlan(u, stairRise(doc, u))
    const base = levelBase(doc, u.levelId) + bottomOf(u)
    const landing = plan.landings[0]
    const under = stairUndersides(plan).find((part) => part.part === 'landing')!
    const { surfaces } = meetings(doc)
    const onLanding = surfaces.filter((s) => Math.abs(s.top - (base + landing.top)) < 1e-9)
    expect(onLanding).toHaveLength(1)
    expect(onLanding[0].bottom).toBeCloseTo(base + under.height(landing.from), 9)
    expect(onLanding[0].top - onLanding[0].bottom).toBeCloseTo(TREAD_THICKNESS + LANDING_DEPTH, 9)
    for (const flight of plan.flights) {
      for (const { top } of flightTreads(flight)) {
        const treads = surfaces.filter((s) => Math.abs(s.top - (base + top)) < 1e-9)
        expect(treads).toHaveLength(1)
        expect(treads[0].top - treads[0].bottom).toBeCloseTo(TREAD_THICKNESS, 9)
      }
    }
  })

  it("a spiral's wedges are TREAD_THICKNESS thick", () => {
    const spiral: Stair = { ...u, kind: 'spiral', at: at(0, 0) }
    const doc = withStair(spiral)
    const plan = stairPlan(spiral, stairRise(doc, spiral))
    const base = levelBase(doc, spiral.levelId)
    const { surfaces } = meetings(doc)
    for (const { top } of plan.spiral!.treads) {
      const wedges = surfaces.filter((s) => Math.abs(s.top - (base + top)) < 1e-9)
      expect(wedges).toHaveLength(1)
      expect(wedges[0].top - wedges[0].bottom).toBeCloseTo(TREAD_THICKNESS, 9)
    }
  })
})
