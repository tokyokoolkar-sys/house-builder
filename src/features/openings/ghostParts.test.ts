// SPEC v57 rule 8: the ghost of an opening is the thing: its own outline, its frame, panes and leaf, and none of it inside the wall.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Opening } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { DOOR_SPECS, WINDOW_SPECS } from '../bar/partPictures'
import { docWith, wall as wallOf } from '../walls/testDocs'
import { cornerCuts } from './corner'
import { ghostCorners, ghostLook, type GhostOf } from './ghostParts'
import type { OpeningPart } from './openingModel'

const ALL = { ...DOOR_SPECS, ...Object.fromEntries(Object.entries(WINDOW_SPECS).map(([look, spec]) => [`window ${look}`, spec])) }
const of = (spec: GhostOf['spec'], more: Partial<GhostOf> = {}): GhostOf => ({ spec, flip: false, wall: wallOf('w', [0, 0, 6, 0]), cut: false, ...more })
const from = ({ size, position }: OpeningPart) => position[2] - size[2] / 2
const to = ({ size, position }: OpeningPart) => position[2] + size[2] / 2

describe('in a wall that is whole', () => {
  it.each(Object.keys(ALL))('%s: its frame, bars and leaves stand out of both faces, whichever side it is set to', (look) => {
    for (const depth of [undefined, 'left', 'right'] as const) {
      for (const wall of [{ thickness: 0.15 }, { thickness: 0.4 }, { thickness: 0.3, offset: 0.08 }]) {
        const { hole, parts } = ghostLook(of(ALL[look as keyof typeof ALL], { depth, wall }))
        const { left, right } = wallSides(wall)
        const solid = parts.filter(({ material }) => material === 'frame' || material === 'leaf')
        expect(solid.length).toBeGreaterThan(0)
        for (const part of [hole, ...solid]) {
          expect(from(part)).toBeLessThan(-left - 0.005)
          expect(to(part)).toBeGreaterThan(right + 0.005)
        }
      }
    }
  })

  it('the leaf lies behind the frame round it', () => {
    const { parts } = ghostLook(of(DOOR_SPECS.door))
    const [frame, leaf] = ['frame', 'leaf'].map((material) => Math.max(...parts.filter((part) => part.material === material).map(to)))
    expect(leaf).toBeLessThan(frame)
  })
})

it('the hole has the outline of the thing: an arch and a round one are no rectangles', () => {
  for (const cut of [false, true]) {
    expect(ghostLook(of(WINDOW_SPECS.wide, { cut })).hole).not.toHaveProperty('outline')
    for (const spec of [DOOR_SPECS.arch, WINDOW_SPECS.arch, WINDOW_SPECS.round]) {
      const { hole } = ghostLook(of(spec, { cut }))
      expect(hole.outline!.length).toBeGreaterThan(8)
      expect(hole.size[0]).toBeCloseTo(spec.width)
      expect(hole.size[1]).toBeCloseTo(spec.height)
    }
  }
})

it('a doorway without a door has a rim, but none along the floor', () => {
  const { parts } = ghostLook(of(DOOR_SPECS.open))
  expect(parts).toHaveLength(3)
  expect(ghostLook(of({ ...DOOR_SPECS.open, sill: 0.9, height: 1 })).parts).toHaveLength(4)
})

describe('v57: a door whose handles and bars stand out of a whole wall', () => {
  const sliding = { ...DOOR_SPECS.glass, height: 2.1 }
  const levers = (more: Partial<GhostOf>, spec: GhostOf['spec'] = DOOR_SPECS.door) =>
    ghostLook(of(spec, more)).parts.filter(({ material, side }) => (material === 'brass' || material === 'steel') && side !== undefined)
  const faceOf = (part: OpeningPart) => part.side

  const middle = (parts: OpeningPart[]) => parts.reduce((sum, { position }) => sum + position[0], 0) / parts.length
  it.each([['door', DOOR_SPECS.door, {}], ['sliding door', sliding, { slides: true }]] as const)('the %s has its handles on both faces, and turned round they are on the other side of it', (_, spec, more) => {
    for (const side of [-1, 1]) {
      const [as, turned] = [false, true].map((flip) => levers({ ...more, flip }, spec).filter((part) => faceOf(part) === side))
      expect(as.length).toBeGreaterThan(0)
      expect(Math.abs(middle(as))).toBeGreaterThan(0.2)
      expect(middle(turned)).toBeCloseTo(-middle(as), 6)
    }
  })

  // Turned round these would look the same, with handles on both faces.
  it.each([
    ['double door', DOOR_SPECS.double, {}],
    ['sliding door of four panels', { ...sliding, width: 4, panes: { across: 4, down: 1 } }, { slides: true }],
    ['sliding door of three', { ...sliding, width: 3, panes: { across: 3, down: 1 } }, { slides: true }],
  ] as const)('the %s has them on the face it hangs on only', (_, spec, more) => {
    expect(new Set(levers(more, spec).map(faceOf))).toEqual(new Set([-1]))
    expect(new Set(levers({ ...more, flip: true }, spec).map(faceOf))).toEqual(new Set([1]))
  })

  it.each([['door', DOOR_SPECS.door, {}, 'leaf'], ['sliding door', sliding, { slides: true }, 'frame']] as const)('the handle of a %s stands on what the ghost draws of it, outside the wall', (_, spec, more, on) => {
    for (const flip of [false, true]) {
      const { parts } = ghostLook(of(spec, { ...more, flip }))
      const face = Math.max(...parts.filter(({ material }) => material === on).map(to))
      for (const handle of levers({ ...more, flip }, spec)) expect(handle.position[2]).toBeCloseTo(handle.side! * face, 9)
    }
  })

  it('the sliding door has no rails in a whole wall, and no two parts are the same box', () => {
    const { parts } = ghostLook(of(sliding, { slides: true }))
    expect(parts.filter(({ material, side }) => material === 'steel' && side === undefined)).toHaveLength(0)
  })

  it('no two parts of a sliding door in a whole wall are the same box, to a hundredth of a millimetre', () => {
    // The two upright sides that lie on each other differ by 1e-16: compared exactly, one box was drawn twice.
    const apart = (a: OpeningPart, b: OpeningPart) => Math.max(...a.size.map((v, i) => Math.abs(v - b.size[i])), ...a.position.map((v, i) => Math.abs(v - b.position[i])))
    for (let panels = 1; panels <= 6; panels++)
      for (let width = 0.6; width <= 4.8 + 1e-9; width += 0.05)
        for (const flip of [false, true]) {
          const spec = { ...sliding, width: +width.toFixed(2), panes: { across: panels, down: 1 } }
          const { parts } = ghostLook(of(spec, { slides: true, flip }))
          const twice = parts.filter((part, i) => parts.slice(0, i).some((before) => before.material === part.material && apart(part, before) < 1e-5))
          expect(twice, `${panels} panels, ${width.toFixed(2)} m, flip ${flip}`).toEqual([])
        }
  })

  it('with the wall cut both faces have their handles', () => {
    expect(new Set(levers({ cut: true }).map(faceOf))).toEqual(new Set([-1, 1]))
  })
})

it('held by a handle it is drawn as it stands in its hole', () => {
  const { parts } = ghostLook(of(WINDOW_SPECS.wide, { cut: true }))
  for (const part of parts) expect(to(part) - from(part)).toBeLessThan(0.3)
})

describe('at a corner', () => {
  const half = (id: string, wallId: string, offset: number): Opening => ({ id, wallId, offset, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), ...structuredClone(WINDOW_SPECS.wide) })
  const doc = docWith({ h: [0, 0, 6, 0], v: [6, 0, 6, 6] })
  doc.openings.b = half('b', 'v', 0.9)

  it('it has the mitre it will have, with the window it meets there', () => {
    const a = half('', 'h', 5.1)
    const cuts = ghostCorners(doc, [a]).get('')
    expect(cuts?.length).toBeGreaterThan(0)
    expect(cuts).toEqual(cornerCuts({ ...doc, openings: { ...doc.openings, a: { ...a, id: 'a' } } }).get('a'))
    const { hole, parts } = ghostLook(of(a, { corners: cuts }))
    const rails = parts.filter(({ size, position }) => size[0] > 1 && position[1] > 0.5)
    expect(rails).toHaveLength(1)
    expect(rails[0].slant).toBeDefined()
    // The pane goes as far as its frame.
    expect([hole.size[0], hole.position[0], hole.slant]).toEqual([rails[0].size[0], rails[0].position[0], rails[0].slant])
  })

  it('away from it the corners of the house are not read', () => {
    expect(ghostCorners(doc, [half('', 'h', 3)]).size).toBe(0)
  })
})
