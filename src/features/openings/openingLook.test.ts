// SPEC v57 rules 8 to 10: which picture a door or window is, for all a saved house can hold, and what picking another makes of it.
import { beforeEach, describe, expect, it } from 'vitest'
import { DOOR_MAX_HEIGHT, GLASS_PATTERNS, OPENING_FILLS, OPENING_PRESETS, OPENING_SHAPES, WALKER_HEIGHT, WINDOW_STYLES } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { patched } from '../../core/editEach'
import { DEFAULT_FINISH } from '../../core/finishes'
import { glassFixed } from '../../core/openingShape'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../walls/testDocs'
import { opening as openingBar } from '../bar/kinds/opening'
import { openingsAs, placedOf } from './changed'
import { chainOf } from './corner'
import { changeOpenings, pictureOpenings } from './edit'
import { openingTopOver } from './limit'
import { hasPanels, lookOf, lookOfOpening, partOfLook, pictured, picturesFor, picturesOf, specOfLook, type OpeningLook, type Seen } from './openingLook'

const LOOKS = [...picturesOf('door'), ...picturesOf('window')].map(({ look }) => look)
const WALL_TOP = 3

/** The same row of numbers every time. */
function dice(seed: number) {
  let state = seed
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let mix = Math.imul(state ^ (state >>> 15), 1 | state)
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix
    return ((mix ^ (mix >>> 14)) >>> 0) / 2 ** 32
  }
  return { next, one: <T,>(all: readonly T[]): T => all[Math.floor(next() * all.length)], size: (min: number, max: number) => Math.round((min + next() * (max - min)) * 100) / 100 }
}

function anySpec(seed: number): Seen {
  const { next, one, size } = dice(seed)
  const spec: Seen = {
    width: size(0.05, 9),
    height: size(0.05, 6),
    sill: next() < 0.5 ? 0 : size(0, 4),
    fill: one(OPENING_FILLS),
    style: one(WINDOW_STYLES),
    panes: { across: 1 + Math.floor(next() * 12), down: 1 + Math.floor(next() * 6) },
  }
  const shape = one([undefined, ...OPENING_SHAPES])
  if (shape) spec.shape = shape
  if (shape === 'arch' && next() < 0.5) spec.rise = size(0, 5)
  if (next() < 0.4) spec.glazing = one(['fixed', 'sliding', 'hinged'])
  if (next() < 0.4) spec.glass = { pattern: one(GLASS_PATTERNS), size: 0.1, tint: 'clear', roughness: 0 }
  return spec
}

const inWall = (spec: Partial<Opening>, wallTop = WALL_TOP): HouseDoc => {
  const doc = docWith({ w: [0, 0, 10, 0] })
  if (wallTop < WALL_TOP) doc.walls.w.low = wallTop
  else doc.walls.w.height = wallTop
  doc.openings.o = { id: 'o', wallId: 'w', offset: 5, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), ...structuredClone(OPENING_PRESETS.windowSmall), ...spec }
  return doc
}

describe('which picture it is', () => {
  it('is that of its own spec, for every picture of the table', () => {
    for (const look of LOOKS) {
      const spec = specOfLook(look)
      const placed = look === 'window:glassWall' ? { ...spec, height: WALL_TOP } : spec
      expect(lookOf(placed, WALL_TOP)).toBe(look)
    }
  })

  it.each<[string, Partial<OpeningSpec> & Partial<Opening>, OpeningLook]>([
    ['a hole high in a wall', { fill: 'none', sill: 1.5, width: 1.8, height: 0.5 }, 'window:wide'],
    ['a big window, nearly square', { width: 1.6, height: 1.4 }, 'window:wide'],
    ['a small one, wider than high', { width: 0.9, height: 0.4 }, 'window:small'],
    ['a hole down to the floor', { fill: 'none', sill: 0, height: 2.4 }, 'door:open'],
    ['an arched double door', { fill: 'doubleDoor', sill: 0, height: 2.3, width: 1.6, shape: 'arch' }, 'door:arch'],
    ['a glass wall 0.5 m wide', { sill: 0, height: WALL_TOP, width: 0.5 }, 'window:glassWall'],
    ['a sliding glass door, wide', { sill: 0, height: 2.4, width: 4 }, 'door:glass'],
    ['fixed glass from the floor, not up to the top', { sill: 0, height: 2.4, width: 0.8, glazing: 'fixed' }, 'window:tall'],
    ['glass blocks from the floor, which never slide', { sill: 0, height: 1, width: 1, glass: { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } }, 'window:small'],
    ['an arched way through', { fill: 'none', sill: 0, height: 2.3, shape: 'arch' }, 'door:arch'],
    ['an arched sliding glass door', { sill: 0, height: 2.3, shape: 'arch' }, 'door:arch'],
    ['an arch a step up', { sill: 0.2, shape: 'arch' }, 'window:arch'],
    ['a round hole', { fill: 'none', shape: 'round', sill: 0 }, 'window:round'],
  ])('%s', (_, spec, look) => {
    expect(lookOfOpening(inWall(spec), 'o')).toBe(look)
  })

  it('is one of them for every spec a house file can hold, and a door for every leaf', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 4000; seed++) {
      const spec = anySpec(seed * 7919)
      const doc = parseDoc(JSON.stringify(inWall(spec)))
      if (doc instanceof Error) throw doc
      const look = lookOfOpening(doc, 'o')!
      expect(LOOKS).toContain(look)
      if (spec.fill === 'door' || spec.fill === 'doubleDoor') expect(partOfLook(look)).toBe('door')
      seen.add(look)
    }
    expect([...seen].sort()).toEqual([...LOOKS].sort())
  })

  it('is none for what the house has no record of', () => {
    expect(lookOfOpening(emptyDoc(), 'o')).toBeNull()
  })
})

describe('v57 (SPEC v57 rule 39): glass that slides is a sliding door, and the rest is a window', () => {
  const glass = (spec: Partial<Opening>, wallTop?: number) => lookOfOpening(inWall({ fill: 'glass', sill: 0, ...spec }, wallTop), 'o')
  const slides = (spec: Partial<Opening>, wallTop?: number) => glass(spec, wallTop) === 'door:glass'

  // Each check below fails when its rule is broken: the sizes in lookOf (SLIDES_FROM), glassFixed, the blocks, the sill, or the arch.
  it('slides from the height one walks through, and not a centimetre lower (the height limit of SLIDES_FROM)', () => {
    expect(slides({ height: WALKER_HEIGHT, width: 0.8 })).toBe(true)
    expect(slides({ height: WALKER_HEIGHT - 0.01, width: 0.8 })).toBe(false)
  })

  it('slides from 0.6 m wide, and not at 0.59 (the width limit of SLIDES_FROM)', () => {
    expect(slides({ height: 2.1, width: 0.6 })).toBe(true)
    expect(slides({ height: 2.1, width: 0.59 })).toBe(false)
  })

  it('up to the top of its wall it is a glass wall, which does not slide (the wholeWall test)', () => {
    expect(glass({ height: 3, width: 0.8 }, 3)).toBe('window:glassWall')
  })

  it('fixed glass does not slide (glassFixed)', () => {
    expect(slides({ height: 2.1, width: 0.8, glazing: 'fixed' })).toBe(false)
  })

  it('glass blocks set to sliding are a window, whatever their setting says (the blocks test)', () => {
    expect(slides({ height: 2.1, width: 0.8, glazing: 'sliding', glass: { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } })).toBe(false)
  })

  it('an arch of glass goes by the same: one that can slide is an Arch door, with no panels, and the rest an arched window', () => {
    const blocks = { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } as const
    expect(glass({ height: 2.3, shape: 'arch' })).toBe('door:arch')
    expect(glass({ height: WALKER_HEIGHT - 0.01, shape: 'arch' })).toBe('window:arch')
    expect(glass({ height: 2.3, shape: 'arch', glazing: 'fixed' })).toBe('window:arch')
    expect(glass({ height: 2.3, shape: 'arch', glazing: 'sliding', glass: blocks })).toBe('window:arch')
  })

  it('low glass on the floor given the Arch of the windows keeps its size and its place', () => {
    useHouse.getState().load(inWall({ fill: 'glass', sill: 0, width: 1.2, height: 1.2 }))
    pictureOpenings('o', 'window:arch')
    expect(useHouse.getState().doc.openings.o).toMatchObject({ shape: 'arch', fill: 'glass', sill: 0, width: 1.2, height: 1.2 })
  })

  it('on a wall up to the roof a glass wall ends at the wall\'s own top, and stays a glass wall', () => {
    // The wall e is under the gable of the roof, so there is more of it than the storey is high.
    const doc = docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0] })
    doc.levels[0].height = 2.3
    const nodes = [[0, 0], [4, 0], [4, 3], [0, 3]].map(([x, z]) => ({ x, z }))
    doc.roofs.r = { id: 'r', levelId: 'ground', nodes, bulges: [0, 0, 0, 0], style: 'gable', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true, overhangs: [0.3, 0.3, 0.3, 0.3], baseOffset: 0, slabThickness: 0.2, slopes: { kind: 'shingle', color: 'sage' }, ends: { kind: 'plaster', color: 'chalk' } }
    doc.walls.e.toRoof = true
    const glassOf = (height: number) => {
      doc.openings.o = { ...inWall({ fill: 'glass', sill: 0, width: 0.9, height }).openings.o, wallId: 'e', offset: 1.5 }
      return lookOfOpening(structuredClone(doc), 'o')
    }
    expect(openingTopOver(structuredClone(doc), doc.walls.e, 1.05, 1.95)).toBeGreaterThan(3)
    expect([2.1, 2.3].map(glassOf)).toEqual(['door:glass', 'window:glassWall'])
  })

  it('glass that stands 2 cm up is a window, not a door (the sill test)', () => {
    expect(slides({ height: 2.1, width: 0.8, sill: 0.02 })).toBe(false)
  })

  it('hasPanels is the look: a sliding door, and no more', () => {
    const doc = inWall({ fill: 'glass', sill: 0, height: 2.1, width: 0.8 })
    const opening = doc.openings.o
    expect(hasPanels(opening, WALL_TOP)).toBe(true)
    expect(hasPanels({ ...opening, height: 1.5 }, WALL_TOP)).toBe(false)
  })

  it('the picture Sliding given to a wall of glass blocks gives clear glass, and undo brings the blocks back', () => {
    const blocks = { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } as const
    useHouse.getState().load(inWall({ glass: blocks, glazing: 'sliding' }))
    pictureOpenings('o', 'door:glass')
    expect(useHouse.getState().doc.openings.o.glass).toBeUndefined()
    expect(useHouse.getState().doc.openings.o.glazing).toBeUndefined()
    useHouse.getState().undo()
    expect(useHouse.getState().doc.openings.o.glass).toEqual(blocks)
  })
})

describe('the pictures', () => {
  it('stand under "New ..." with their own sort alone, and under "Change this ..." with their own sort first', () => {
    expect(picturesOf('window').map(({ look }) => look)).toEqual(LOOKS.slice(6))
    expect([...new Set(picturesFor('door').map(({ group }) => group))]).toEqual(['Doors', 'Windows'])
    expect([...new Set(picturesFor('window').map(({ group }) => group))]).toEqual(['Windows', 'Doors'])
  })

  it('no two are called alike, though Arch and Glass stand under both', () => {
    const names = picturesFor('door').map(({ name }) => name)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toEqual(expect.arrayContaining(['Arch door', 'Arch window', 'Sliding door', 'Glass wall']))
  })
})

describe('another picture picked for it (rule 9)', () => {
  const opening = () => useHouse.getState().doc.openings.o
  const load = (doc: HouseDoc) => {
    useHouse.getState().load(doc)
    useUI.setState({ toasts: [], viewing: null })
  }
  beforeEach(() => load(inWall({})))

  it('gives the filling, the straight shape, the sizes and the panes; the middle, the way it opens, frame, glass, depth and leaf stay', () => {
    const own = {
      flip: true,
      depth: 'left',
      style: 'modern',
      frame: { kind: 'wood', color: 'forest' },
      leaf: { kind: 'painted', color: 'forest' },
      glass: { pattern: 'ribs', size: 0.03, tint: 'grey', roughness: 0.2 },
      unit: { kind: 'triple' },
      shape: 'arch',
      rise: 0.2,
    } satisfies Partial<Opening>
    load(inWall(own))
    pictureOpenings('o', 'window:wide')
    expect(opening()).toMatchObject({ ...patched(own as Opening, { shape: undefined, rise: undefined }), offset: 5, width: 1.8, height: 1.3, sill: 0.9, panes: { across: 3, down: 2 }, fill: 'glass' })
    expect(opening()).not.toHaveProperty('shape')
    expect(opening()).not.toHaveProperty('rise')
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('Arch and Round only shape a window that is one already', () => {
    load(inWall({ width: 1.4, height: 1.2, sill: 1, panes: { across: 2, down: 2 } }))
    pictureOpenings('o', 'window:arch')
    expect(opening()).toMatchObject({ shape: 'arch', width: 1.4, height: 1.2, sill: 1, panes: { across: 2, down: 2 } })
    pictureOpenings('o', 'window:round')
    expect(opening()).toMatchObject({ shape: 'round', width: 1.2, height: 1.2, sill: 1 })
    // Of a door it becomes the whole picture.
    pictureOpenings('o', 'door:arch')
    expect(opening()).toMatchObject({ shape: 'arch', width: 1, height: 2.3, sill: 0, fill: 'door' })
  })

  it('what is an arch already keeps how high it rises, also among several, and a round one its size', () => {
    const doc = inWall({ shape: 'arch', width: 1.2, height: 1.6, sill: 0.6, rise: 0.2 })
    doc.openings.p = { ...doc.openings.o, id: 'p', offset: 2, shape: 'round', width: 1, height: 1 }
    delete doc.openings.p.rise
    load(doc)
    pictureOpenings('o', 'window:arch')
    pictureOpenings('p', 'window:round')
    expect(useHouse.getState().doc).toEqual(doc)
    pictureOpenings(['o', 'p'], 'window:arch')
    expect(opening()).toEqual(doc.openings.o)
    expect(useHouse.getState().doc.openings.p).toMatchObject({ shape: 'arch', width: 1, height: 1 })
  })

  it('a glass wall goes up to the top of its wall, and a glass door slides whatever it was', () => {
    load(inWall({ glazing: 'fixed' }, 2.8))
    pictureOpenings('o', 'window:glassWall')
    expect(opening()).toMatchObject({ sill: 0, height: 2.8 })
    pictureOpenings('o', 'door:glass')
    expect(opening().glazing).toBeUndefined()
    load(inWall({ glass: { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } }))
    pictureOpenings('o', 'door:glass')
    expect(opening().glass).toBeUndefined()
    expect(opening().glazing).toBeUndefined()
  })

  it('is the picture that was picked, or it stays as it was and says why: of every spec, for every picture', () => {
    let taken = 0
    for (let seed = 1; seed <= 400; seed++) {
      const doc = inWall(anySpec(seed * 104729), seed % 3 === 0 ? 2.5 : 5)
      for (const look of LOOKS) {
        const { openings, refused } = openingsAs(doc, ['o'], (own, house) => pictured(house, own, look))
        if (refused.size > 0) expect(refused.get('o')).toMatch(/\S/)
        else if (openings.length > 0) {
          taken++
          expect([seed, lookOfOpening({ ...doc, openings: { o: openings[0] } }, 'o')]).toEqual([seed, look])
        } else expect(lookOfOpening(doc, 'o')).toBe(look)
      }
    }
    expect(taken).toBeGreaterThan(2000)
  })

  it('a door taller than its wall allows stays and says so', () => {
    load(inWall({ sill: 0.5, height: 0.8 }, 2.2))
    pictureOpenings('o', 'door:arch')
    expect(opening()).toMatchObject({ fill: 'glass', height: 0.8 })
    expect(useUI.getState().toasts.map(({ message }) => message)).toEqual([expect.stringContaining('Too tall')])
    expect(DOOR_MAX_HEIGHT).toBeGreaterThan(2.2)
  })

  it('of several in one step, those it cannot be staying as they were, with one message', () => {
    const doc = inWall({}, 3)
    doc.openings.p = { ...doc.openings.o, id: 'p', offset: 2 }
    // Beside the wall's end there is no room for a wide one.
    doc.openings.q = { ...doc.openings.o, id: 'q', offset: 9.4 }
    load(doc)
    pictureOpenings(['q', 'p', 'o'], 'window:wide')
    const { openings } = useHouse.getState().doc
    expect([openings.o.width, openings.p.width, openings.q.width]).toEqual([1.8, 1.8, 0.8])
    expect(useHouse.getState().past).toHaveLength(1)
    expect(useUI.getState().toasts.map(({ message }) => message)).toEqual([expect.stringMatching(/^1 of 3 stays as it was: /)])
  })
})

describe('a window round a corner is two, and stays one', () => {
  /** Two walls that meet at (4, 0), or a room with a window from corner to corner between the two. */
  function corner(round = false): HouseDoc {
    const doc = docWith(round ? { h: [0, 0, 4, 0], v: [4, 0, 4, 4], l: [0, 4, 0, 0] } : { h: [0, 0, 4, 0], v: [4, 0, 4, 4] })
    const half = (id: string, wallId: string, offset: number, width: number): Opening => ({
      id, wallId, offset, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), ...structuredClone(OPENING_PRESETS.windowSmall), width, height: 1.2, sill: 1,
    }) // prettier-ignore
    doc.openings.a = round ? half('a', 'h', 2, 4) : half('a', 'h', 3.4, 1.2)
    doc.openings.b = half('b', 'v', 0.6, 1.2)
    if (round) doc.openings.c = half('c', 'l', 3.5, 1)
    return doc
  }
  const all = (doc: HouseDoc) => Object.keys(doc.openings).sort()
  const load = (doc: HouseDoc) => {
    useHouse.getState().load(doc)
    useUI.setState({ toasts: [], viewing: null })
  }

  it('is a chain of all its halves to begin with', () => {
    expect(chainOf(corner(), 'a').sort()).toEqual(['a', 'b'])
    expect(chainOf(corner(true), 'b').sort()).toEqual(['a', 'b', 'c'])
  })

  it.each([false, true])('every picture leaves it one or leaves it as it was (round a room: %s)', (round) => {
    for (const ids of [['a'], ['b'], ['a', 'b'], ['b', 'a']]) {
      for (const look of LOOKS) {
        const doc = corner(round)
        load(doc)
        pictureOpenings(ids, look)
        const now = useHouse.getState().doc
        expect([look, ids, chainOf(now, 'a').sort()]).toEqual([look, ids, all(doc)])
        const same = JSON.stringify(now.openings) === JSON.stringify(doc.openings)
        const messages = useUI.getState().toasts.length
        expect([look, same, messages]).toEqual([look, same, same ? 1 : 0])
      }
    }
  })

  it('the side at the corner stays there, and the other half takes filling, height and panes', () => {
    load(corner())
    pictureOpenings('a', 'window:tall')
    const { a, b } = useHouse.getState().doc.openings
    expect(a).toMatchObject({ width: 0.8, offset: 3.6, height: 1.6, sill: 0.6, panes: { across: 1, down: 2 } })
    expect(b).toMatchObject({ width: 1.2, offset: 0.6, height: 1.6, sill: 0.6, panes: { across: 1, down: 2 } })
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('how each half opens is the picture\'s to say of that half by its own glass', () => {
    const blocks = { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } as const
    // Set to swing and pulled up from the floor it is a window, and may be half of a corner one: any other picture takes that away (rule 49).
    for (const look of ['window:small', 'window:tall', 'window:glassWall', 'door:glass', 'door:open'] as const)
      for (const picked of ['a', 'b']) {
        const doc = corner()
        doc.openings.b.glazing = 'hinged'
        load(doc)
        pictureOpenings(picked, look)
        const { a, b } = useHouse.getState().doc.openings
        expect([look, picked, a.fill, a.glazing, b.glazing]).toEqual([look, picked, look === 'door:open' ? 'none' : 'glass', undefined, undefined])
        expect(useUI.getState().toasts).toEqual([])
      }
    // What the other half was set to stays, where the picture says nothing of it.
    const doc = corner()
    doc.openings.a.glazing = 'hinged'
    doc.openings.b.glazing = 'fixed'
    load(doc)
    pictureOpenings('a', 'window:tall')
    expect(useHouse.getState().doc.openings.a.glazing).toBeUndefined()
    expect(useHouse.getState().doc.openings.b.glazing).toBe('fixed')
    // Sliding: the half of glass blocks comes in clear glass, whichever was picked.
    for (const picked of ['a', 'b']) {
      const doc = corner()
      doc.openings.b.glass = blocks
      load(doc)
      pictureOpenings(picked, 'door:glass')
      expect(useHouse.getState().doc.openings.b.glass).toBeUndefined()
      expect(glassFixed(useHouse.getState().doc.openings.b)).toBe(false)
    }
  })

  it('a half that is locked is not made another by a picture of the one beside it, which is grey and says why; its height follows', () => {
    const doc = corner()
    doc.walls.v.locked = true
    load(doc)
    pictureOpenings('a', 'window:tall')
    expect(useHouse.getState().doc.openings).toEqual(doc.openings)
    expect(useUI.getState().toasts.map(({ message }) => message)).toEqual(['The rest of its corner window is locked'])
    const { looks, says } = openingBar.thing!.pictures!.refused!(doc, 'a')!
    expect(looks).toContain('window:tall')
    expect(says).toContain('locked')
    changeOpenings('Resize', 'a', (own) => ({ ...placedOf(own), spec: { ...placedOf(own).spec, height: 1.4 } }))
    expect(useHouse.getState().doc.openings.b.height).toBe(1.4)
  })

  it('one half that has no room leaves the other as it was', () => {
    const doc = corner()
    // The other's wall is lower.
    doc.walls.v.low = 2.3
    load(doc)
    pictureOpenings(['a', 'b'], 'window:glassWall')
    expect(useHouse.getState().doc.openings).toEqual(doc.openings)
    expect(useUI.getState().toasts).toHaveLength(1)
  })
})
