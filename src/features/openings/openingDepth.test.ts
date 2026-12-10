import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { Wall } from '../../core/types'
import { FRAME_DEPTH, DEFAULT_SITE, frameCentre, frameDepth, openingParts, openingSite, RECESSED_FRAME_DEPTH } from './openingModel'

/** A 15 cm wall centred on its line, with no depth set on the opening: today's frame. */
const plain = {} as Pick<Wall, 'thickness' | 'offset'>
const window = OPENING_PRESETS.windowSmall
const door = OPENING_PRESETS.door

describe('frame depth and centre (SPEC v12 rule 12)', () => {
  it('keeps a centred 15 cm frame exactly as before: 19 cm deep, on the line', () => {
    expect(frameDepth(plain, {})).toBeCloseTo(FRAME_DEPTH)
    expect(FRAME_DEPTH).toBeCloseTo(0.19)
    expect(frameCentre(plain, {})).toBe(0)
    expect(openingSite(plain, {})).toEqual(DEFAULT_SITE)
  })

  it('makes a frame set to a face 8 cm deep, standing 2 cm proud of that face', () => {
    expect(frameDepth(plain, { depth: 'left' })).toBe(RECESSED_FRAME_DEPTH)
    // The left face is 7.5 cm from the line; the centre sits 2 cm inside it, and the outside is 2 cm past it.
    const left = frameCentre(plain, { depth: 'left' })
    expect(left).toBeCloseTo(0.055)
    expect(left + RECESSED_FRAME_DEPTH / 2).toBeCloseTo(0.095)
    expect(frameCentre(plain, { depth: 'right' })).toBeCloseTo(-0.055)
  })

  it('puts a centred frame on the body of an offset wall, not on the line', () => {
    expect(frameCentre({ offset: 0.05 }, {})).toBe(0.05)
    expect(openingSite({ offset: 0.05 }, {}).frameZ).toBeCloseTo(-0.05)
  })

  it('gives a thick wall a frame through its whole body', () => {
    expect(frameDepth({ thickness: 0.6 }, {})).toBeCloseTo(0.64)
  })
})

describe('openingParts on a set-back frame', () => {
  it('draws the jambs, sill rail and glass on the recessed frame, with the ledge on that face only', () => {
    const site = openingSite(plain, { depth: 'left' })
    const parts = openingParts(window, false, site)
    const frames = parts.filter((part) => part.material === 'frame')
    const jambs = frames.filter((part) => part.size[0] === 0.05 && part.size[1] === window.height)
    expect(jambs.length).toBe(2)
    for (const jamb of jambs) {
      expect(jamb.size[2]).toBeCloseTo(RECESSED_FRAME_DEPTH)
      expect(jamb.position[2]).toBeCloseTo(site.frameZ)
    }
    const glass = parts.find((part) => part.material === 'glass')!
    expect(glass.position[2]).toBeCloseTo(site.frameZ)
    // The ledge reaches from 6 cm inside the left face to 5 cm past it, and no further right.
    const ledge = frames.find((part) => part.size[0] > window.width && part.size[1] < 0.1)!
    expect(ledge.position[2]).toBeCloseTo(-0.07)
    expect(ledge.size[2]).toBeCloseTo(0.11)
  })

  it('keeps a door leaf inside its frame', () => {
    const site = openingSite(plain, { depth: 'left' })
    const [leaf] = openingParts(door, false, site).filter((part) => part.material === 'leaf')
    // The leaf's 4 cm sit within the frame's 8 cm around its centre.
    expect(Math.abs(leaf.position[2] - site.frameZ) + 0.02).toBeLessThanOrEqual(RECESSED_FRAME_DEPTH / 2)
  })

  it('leaves the parts of a default opening where they were', () => {
    expect(openingParts(window, false, DEFAULT_SITE)).toEqual(openingParts(window, false))
  })
})
