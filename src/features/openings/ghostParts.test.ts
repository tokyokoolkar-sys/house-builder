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
