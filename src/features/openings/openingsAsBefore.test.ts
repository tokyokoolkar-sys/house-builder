// SPEC v57, the glass door that swings ("Right when"): every opening of a house saved before it is drawn as it was, to the last box. The
// digests were taken by the code before it (b7b930e6), one for each house and each picture, so that a failure names it.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { GlassUnit, HouseDoc, Opening, Wall } from '../../core/types'
import { bigHouse } from '../../dev/bigHouse'
import { referenceHouses } from '../../dev/referenceHouses'
import { DOOR_SPECS, WINDOW_SPECS } from '../bar/partPictures'
import { isPassage } from '../furniture/clashes'
import { screenHouse, trialHouse } from '../walls/hangingTrial'
import { docWith } from '../walls/testDocs'
import { bentOpeningParts } from './bentOpening'
import { cornerCuts } from './corner'
import { ghostLook } from './ghostParts'
import { lookOfOpening, slidesIn } from './openingLook'
import { openingSite } from './openingModel'
import { openingLine } from './runLine'
import { drawnParts } from './slidingDoor'
import { standingOf } from './runs'

/** A short digest of a value, every number whole; a handle is told by its name, not by its thousands of numbers. */
function digest(value: unknown): string {
  const text = JSON.stringify(value, (name, v: unknown) => (name === 'mesh' ? (v as { id: string }).id : Object.is(v, -0) ? '-0' : v))
  let [h1, h2] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36)
}

/** All that is worked out of one opening, turned both ways, as it stands and in a wall that curves. */
function madeOf(doc: HouseDoc, stored: Opening): unknown[] {
  const wall = doc.walls[stored.wallId]
  const corners = cornerCuts(doc).get(stored.id)
  const curved: Wall = { ...wall, bulge: 0.6 }
  return [false, true].map((flip) => {
    const opening = { ...stored, flip }
    const [slides, site, line] = [slidesIn(doc, wall, opening), openingSite(wall, opening), openingLine(doc, opening)?.line]
    const { thickness, offset } = wall
    const ghosts = [true, false].map((cut) => ghostLook({ spec: opening, flip, depth: opening.depth, wall: { thickness, offset }, unit: opening.unit, corners, cut, slides }))
    return [
      lookOfOpening(doc, stored.id),
      isPassage(opening),
      standingOf(doc, opening).topLimit,
      drawnParts(opening, flip, slides, site, corners, opening.unit),
      line && bentOpeningParts(line, opening, opening.offset, site, flip, corners, slides),
      bentOpeningParts(curved, opening, opening.offset, site, flip, [], slides),
      ghosts,
    ]
  })
}

const ofHouse = (doc: HouseDoc) => [Object.keys(doc.openings).length, digest(Object.values(doc.openings).map((opening) => madeOf(doc, opening)))]

const PICTURES = {
  ...Object.fromEntries((['door', 'double', 'glass', 'arch', 'open'] as const).map((look) => [`door ${look}`, DOOR_SPECS[look]])),
  ...Object.fromEntries((['small', 'tall', 'wide', 'round', 'arch', 'glassWall'] as const).map((look) => [`window ${look}`, WINDOW_SPECS[look]])),
}
const UNITS: (GlassUnit | undefined)[] = [undefined, { kind: 'triple' }]

/** One picture in every glass, frame and way to open there was, in a wall it does not reach the top of. */
function ofPicture(name: string): string {
  const all: unknown[] = []
  for (const glazing of [undefined, 'fixed', 'sliding'] as const)
    for (const style of ['classic', 'modern'] as const)
      for (const pattern of [undefined, 'blocks'] as const)
        for (const unit of UNITS)
          for (const more of [{}, { width: 3, panes: { across: 3, down: 2 } }, { sill: 0, height: 1.2 }]) {
            const doc = docWith({ w: [0, 0, 8, 0] })
            doc.walls.w.height = 3
            const opening: Opening = { ...structuredClone(PICTURES[name]), ...more, id: 'o', wallId: 'w', offset: 4, flip: false, style, frame: DEFAULT_FINISH.frame(style), leaf: DEFAULT_FINISH.leaf() }
            if (glazing) opening.glazing = glazing
            if (pattern) opening.glass = { pattern, size: 0.1, tint: 'clear', roughness: 0 }
            if (unit) opening.unit = unit
            doc.openings.o = opening
            all.push(madeOf(doc, opening))
          }
  return digest(all)
}

describe('what was there before the glass door that swings is drawn as it was', () => {
  it.each(Object.entries({ ...referenceHouses(), big: bigHouse(), trial: trialHouse(), screen: screenHouse() }))('in the house %s', (_, doc) => {
    expect(ofHouse(doc)).toMatchSnapshot()
  }, 60_000)

  it.each(Object.keys(PICTURES))('for the picture %s', (name) => {
    expect(ofPicture(name)).toMatchSnapshot()
  }, 60_000)
})
