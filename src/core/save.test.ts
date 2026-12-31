import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SITE, OPENING_PRESETS, ROOF_OVERHANG_MAX, ROOF_PITCH_MIN } from './constants'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import { docText, importFile, initPersistence, newChallenge, newProject, parseDoc, renameOne } from './save'
import { readIndex } from './projects'
import { useHouse } from './store'
import type { HouseDoc } from './types'
import { useUI } from './ui'

const plaster = (color: string) => ({ kind: 'plaster', color })
const steel = () => ({ kind: 'metal', color: '#6e757d' })

const valid = () => ({
  // v21: a version 16 house, on the 24 m lot every older save gets, at the placeholder site (v22: version 17)
  version: 18,
  lot: { w: 24, d: 24 },
  site: { ...DEFAULT_SITE },
  levels: [
    { id: 'ground', height: 3 },
    { id: 'l2', height: 2.7 },
  ],
  walls: {
    w1: {
      id: 'w1',
      levelId: 'ground',
      a: { x: 0, z: 0 },
      b: { x: 4, z: 0 },
      bulge: 0,
      finish: {
        left: plaster('chalk'),
        right: { kind: 'brick', color: '#a85d42' },
      },
      band: {
        right: { height: 1.2, finish: { kind: 'stone', color: 'stone' } },
      },
    },
    w2: {
      id: 'w2',
      levelId: 'ground',
      a: { x: 4, z: 0 },
      b: { x: 4, z: 4 },
      bulge: 0,
      finish: { left: plaster('chalk'), right: plaster('chalk') },
      heightTo: 'l2',
    },
    w3: {
      id: 'w3',
      levelId: 'ground',
      a: { x: 4, z: 4 },
      b: { x: 0, z: 4 },
      bulge: 0,
      finish: { left: plaster('chalk'), right: plaster('teal') },
      height: 4.7,
    },
  },
  openings: {
    o1: {
      id: 'o1',
      wallId: 'w1',
      offset: 1,
      flip: false,
      width: 1.2,
      height: 1.4,
      sill: 0.8,
      fill: 'glass',
      style: 'modern',
      panes: { across: 3, down: 2 },
      frame: { kind: 'wood', color: '#123abc' },
      leaf: { kind: 'wood', color: '#b98a5e' },
    },
  },
  floors: {
    f1: {
      id: 'f1',
      levelId: 'l2',
      nodes: [
        { x: 0, z: 0 },
        { x: 1, z: 0 },
        { x: 1, z: 1 },
      ],
      finish: { kind: 'carpet', color: 'rose' },
      height: 0.6,
      sideFinish: plaster('sage'),
    },
  },
  roofs: {
    r1: {
      id: 'r1',
      levelId: 'l2',
      nodes: [
        { x: 0, z: 0 },
        { x: 2, z: 0 },
        { x: 2, z: 2 },
      ],
      bulges: [0, 0.4, 0],
      style: 'flat',
      pitchDeg: 35,
      pitchDegB: 42,
      ridgeAlongFirstEdge: true,
      overhangs: [0.6, 0.3, 0],
      baseOffset: -0.2,
      slabThickness: 0.3,
      slopes: { kind: 'metal', color: 'teal' },
      ends: plaster('ink'),
    },
  },
  columns: {
    c1: {
      id: 'c1',
      levelId: 'ground',
      at: { x: 5, z: 5 },
      section: 'round',
      width: 0.25,
      height: 3,
      finish: steel(),
    },
  },
  stairs: {
    s1: {
      id: 's1',
      levelId: 'ground',
      at: { x: 1, z: 1 },
      dir: 3,
      width: 1,
      finish: { kind: 'concrete', color: '#c8bfae' },
    },
  },
  voids: {
    v1: {
      id: 'v1',
      levelId: 'l2',
      nodes: [
        { x: 0, z: 0 },
        { x: 2, z: 0 },
        { x: 2, z: 2 },
      ],
      railing: true,
      railingFinish: steel(),
    },
  },
  rooms: {
    rm1: {
      id: 'rm1',
      levelId: 'ground',
      at: { x: 2, z: 2 },
      floor: { kind: 'herringbone', color: '#be9060' },
      ceiling: plaster('sky'),
    },
  },
  customColors: ['#123abc', '#a85d42'],
  railings: {},
  furniture: {},
  roomLabels: {},
  shapes: {
    s1: {
      id: 's1',
      levelId: 'l2',
      kind: 'cylinder',
      mode: 'solid',
      at: { x: 1, z: 2 },
      lift: 0.3,
      size: { x: 0.8, y: 1.5, z: 0.8 },
      rotation: { yaw: 0.5, pitch: 0.25, roll: 0 },
      finish: { kind: 'brick', color: 'terracotta' },
    },
    s2: {
      id: 's2',
      levelId: 'ground',
      kind: 'prism',
      mode: 'cut',
      at: { x: 1, z: 0 },
      lift: 1,
      size: { x: 1, y: 1, z: 0.17 },
      rotation: { yaw: 0, pitch: 0, roll: 0 },
      finish: plaster('chalk'),
      outline: [
        { x: -0.5, z: 0 },
        { x: 0.5, z: 0 },
        { x: 0, z: 1 },
      ],
      attach: { wallId: 'w1', offset: 1, side: 'right' },
    },
  },
  repeats: {},
})

/** A house saved by v5 of the game: paint colours and fixed looks, no finishes, slabs between the walls. */
const versionFour = () => ({
  version: 4,
  levels: [
    { id: 'ground', height: 3 },
    { id: 'l2', height: 2.7 },
  ],
  walls: {
    w1: {
      id: 'w1',
      levelId: 'ground',
      a: { x: 0, z: 0 },
      b: { x: 4, z: 0 },
      bulge: 0,
      paint: { left: 'chalk', right: 'sage' },
    },
    w2: {
      id: 'w2',
      levelId: 'ground',
      a: { x: 4, z: 0 },
      b: { x: 4, z: 4 },
      bulge: 0,
      paint: { left: 'chalk', right: 'chalk' },
      heightTo: 'l2',
    },
    w3: {
      id: 'w3',
      levelId: 'ground',
      a: { x: 4, z: 4 },
      b: { x: 0, z: 4 },
      bulge: 0,
      paint: { left: 'chalk', right: 'chalk' },
      height: 4.5,
    },
  },
  openings: {
    o1: {
      id: 'o1',
      wallId: 'w1',
      offset: 1,
      flip: false,
      width: 1.2,
      height: 1.4,
      sill: 0.8,
      fill: 'glass',
      style: 'modern',
      panes: { across: 3, down: 2 },
    },
  },
  floors: {
    f1: {
      id: 'f1',
      levelId: 'l2',
      nodes: [
        { x: 0, z: 0 },
        { x: 1, z: 0 },
        { x: 1, z: 1 },
      ],
      material: 'oak',
      height: 0.6,
      sidePaint: 'sage',
    },
  },
  roofs: {
    r1: {
      id: 'r1',
      levelId: 'l2',
      nodes: [
        { x: 0, z: 0 },
        { x: 2, z: 0 },
        { x: 2, z: 2 },
      ],
      bulges: [0, 0.4, 0],
      style: 'flat',
      pitchDeg: 35,
      ridgeAlongFirstEdge: true,
      overhang: 0.6,
      baseOffset: -0.2,
      slabThickness: 0.3,
    },
  },
  columns: {
    c1: {
      id: 'c1',
      levelId: 'ground',
      at: { x: 5, z: 5 },
      section: 'round',
      width: 0.25,
      height: 3,
    },
  },
  stairs: {
    s1: { id: 's1', levelId: 'ground', at: { x: 1, z: 1 }, dir: 3, width: 1 },
  },
  voids: {
    v1: {
      id: 'v1',
      levelId: 'l2',
      nodes: [
        { x: 0, z: 0 },
        { x: 2, z: 0 },
        { x: 2, z: 2 },
      ],
      railing: true,
    },
  },
})

/** A house saved by v4 of the game: storeys, but no platforms, voids or tall walls. */
const versionThree = () => {
  const raw = versionFour()
  drop(raw, 'voids')
  drop(raw.floors.f1, 'height')
  drop(raw.floors.f1, 'sidePaint')
  drop(raw.walls.w2, 'heightTo')
  drop(raw.walls.w3, 'height')
  return { ...raw, version: 3 }
}

/** A house saved by v3 of the game: one storey, overhang from the wall centre line. */
const versionTwo = () => {
  const raw = versionFour()
  for (const item of [raw, raw.walls.w1, raw.walls.w2, raw.walls.w3, raw.floors.f1, raw.roofs.r1, raw.columns.c1])
    drop(item, 'levelId')
  drop(raw, 'levels')
  drop(raw, 'stairs')
  drop(raw, 'voids')
  drop(raw.floors.f1, 'height')
  drop(raw.floors.f1, 'sidePaint')
  drop(raw.walls.w2, 'heightTo')
  drop(raw.walls.w3, 'height')
  return { ...raw, version: 2 }
}

/** A house saved by v1 or v2 of the game, before holes, curved roofs and columns. */
const versionOne = () => ({
  version: 1,
  walls: {
    w1: {
      id: 'w1',
      a: { x: 0, z: 0 },
      b: { x: 6, z: 0 },
      bulge: 0,
      paint: { left: 'chalk', right: 'sage' },
    },
  },
  openings: {
    o1: { id: 'o1', wallId: 'w1', kind: 'door', offset: 1, flip: true },
    o2: { id: 'o2', wallId: 'w1', kind: 'windowTall', offset: 3, flip: false },
    o3: {
      id: 'o3',
      wallId: 'w1',
      kind: 'doubleDoor',
      offset: 4.5,
      flip: false,
    },
  },
  floors: {},
  roofs: {
    r1: {
      id: 'r1',
      nodes: [
        { x: 0, z: 0 },
        { x: 2, z: 0 },
        { x: 2, z: 2 },
        { x: 0, z: 2 },
      ],
      style: 'gable',
      pitchDeg: 40,
      ridgeAlongFirstEdge: false,
    },
  },
})
type Raw = ReturnType<typeof valid>
const parseWith = (change: (raw: Raw) => void) => {
  const raw = valid()
  change(raw)
  return parseDoc(JSON.stringify(raw))
}
// Lets a test put a wrong type into a field.
const set = (target: object, key: string, value: unknown) => void Reflect.set(target, key, value)
const drop = (target: object, key: string) => void Reflect.deleteProperty(target, key)

describe('parseDoc on a version 1 house', () => {
  const migrated = () => parseDoc(JSON.stringify(versionOne())) as HouseDoc

  it('refuses a Glass wall, which v1 never had', () => {
    const raw = versionOne()
    raw.openings.o1.kind = 'glassWall'
    expect(parseDoc(JSON.stringify(raw))).toBeInstanceOf(Error)
  })

  it('comes back as version 12 with one ground level, no columns, stairs, voids, room finishes or custom colours', () => {
    expect(migrated().version).toBe(37)
    expect(migrated().rooms).toEqual({})
    expect(migrated().customColors).toEqual([])
    expect(migrated().voids).toEqual({})
    expect(migrated().levels).toEqual([{ id: 'ground', height: 3 }])
    expect(migrated().columns).toEqual({})
    expect(migrated().stairs).toEqual({})
    expect(migrated().walls.w1.levelId).toBe('ground')
  })

  it('gives each opening the size and fill its kind had, keeping where it sits', () => {
    const { openings } = migrated()
    const look = {
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
    }
    expect(openings.o1).toEqual({
      id: 'o1',
      wallId: 'w1',
      offset: 1,
      flip: true,
      ...OPENING_PRESETS.door,
      ...look,
    })
    expect(openings.o2).toEqual({
      id: 'o2',
      wallId: 'w1',
      offset: 3,
      flip: false,
      width: 0.8,
      height: 1.6,
      sill: 0.6,
      fill: 'glass',
      style: 'classic',
      panes: { across: 1, down: 2 },
      ...look,
    })
    expect(openings.o3).toMatchObject({
      width: 1.6,
      height: 2.1,
      sill: 0,
      fill: 'doubleDoor',
    })
    expect(openings).not.toHaveProperty('o1.kind')
  })

  it('gives each roof straight edges and the settings every v1 roof had, overhang measured from the wall face', () => {
    expect(migrated().roofs.r1).toEqual({
      ...versionOne().roofs.r1,
      levelId: 'ground',
      bulges: [0, 0, 0, 0],
      pitchDegB: versionOne().roofs.r1.pitchDeg,
      overhangs: [0.225, 0.225, 0.225, 0.225],
      baseOffset: 0,
      slabThickness: 0.2,
      slopes: { kind: 'shingle', color: '#9c5b3e' },
      ends: { kind: 'plaster', color: 'chalk' },
    })
  })

  it('turns paint colours into plaster finishes of the same colour', () => {
    expect(migrated().walls.w1.finish).toEqual({
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'sage' },
    })
    expect(migrated().walls.w1).not.toHaveProperty('paint')
  })

  it('reads back unchanged once saved as version 12', () => {
    expect(parseDoc(JSON.stringify(migrated()))).toEqual(migrated())
  })

  it('still rejects an unknown v1 kind', () => {
    const raw = versionOne()
    raw.openings.o1.kind = 'hatch'
    expect((parseDoc(JSON.stringify(raw)) as Error).message).toMatch(/openings\.o1\.kind/)
  })

  it('does not take a cone from a v1 file', () => {
    const raw = versionOne()
    raw.roofs.r1.style = 'cone'
    expect(parseDoc(JSON.stringify(raw))).toBeInstanceOf(Error)
  })
})

describe('parseDoc on a version 2 house', () => {
  const migrated = () => parseDoc(JSON.stringify(versionTwo())) as HouseDoc

  it('puts everything on one 3 m ground level, with no stairs', () => {
    const doc = migrated()
    expect(doc.version).toBe(37)
    expect(doc.levels).toEqual([{ id: 'ground', height: 3 }])
    expect(doc.stairs).toEqual({})
    for (const item of [doc.walls.w1, doc.floors.f1, doc.roofs.r1, doc.columns.c1]) expect(item.levelId).toBe('ground')
  })

  it('moves the overhang from the wall centre line to the outer face, keeping the roof edge in place', () => {
    expect(migrated().roofs.r1.overhangs).toEqual([0.525, 0.525, 0.525])
  })

  it.each([
    [0.3, 0.225],
    [0.075, 0],
    [0, 0],
    [1, 0.925],
  ])('turns a centre-line overhang of %d into %d from the face', (before, after) => {
    const raw = versionTwo()
    raw.roofs.r1.overhang = before
    expect((parseDoc(JSON.stringify(raw)) as HouseDoc).roofs.r1.overhangs).toEqual([after, after, after])
  })

  it('ignores a levelId a v2 file happens to carry', () => {
    const raw = versionTwo()
    set(raw.walls.w1, 'levelId', 'l9')
    expect((parseDoc(JSON.stringify(raw)) as HouseDoc).walls.w1.levelId).toBe('ground')
  })
})

describe('parseDoc on a version 3 house', () => {
  const migrated = () => parseDoc(JSON.stringify(versionThree())) as HouseDoc

  it('comes back as version 12 looking the same: flat chalk-sided floors, no voids, no tall walls', () => {
    const doc = migrated()
    expect(doc.version).toBe(37)
    expect(doc.voids).toEqual({})
    expect(doc.floors.f1).toMatchObject({
      height: 0,
      sideFinish: { kind: 'plaster', color: 'chalk' },
    })
    expect(doc.walls.w2).not.toHaveProperty('heightTo')
    expect(doc.levels).toEqual(versionFour().levels)
  })

  it('ignores tall-wall fields and voids a v3 file happens to carry', () => {
    const raw = { ...versionFour(), version: 3 }
    set(raw.floors.f1, 'height', 'tall')
    const doc = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(doc.walls.w2).not.toHaveProperty('heightTo')
    expect(doc.walls.w3).not.toHaveProperty('height')
    expect(doc.voids).toEqual({})
    expect(doc.floors.f1.height).toBe(0)
  })
})

describe('parseDoc on a version 4 house', () => {
  const migrated = () => parseDoc(JSON.stringify(versionFour())) as HouseDoc
  const plain = (color: string) => ({ kind: 'plaster', color })

  it('comes back as version 12 with no room finishes and no custom colours', () => {
    const doc = migrated()
    expect(doc.version).toBe(37)
    expect(doc.rooms).toEqual({})
    expect(doc.customColors).toEqual([])
    expect(doc.levels).toEqual(versionFour().levels)
  })

  it('turns wall paint and platform sides into plaster finishes, and floor materials into finishes in their own colour', () => {
    const doc = migrated()
    expect(doc.walls.w1.finish).toEqual({
      left: plain('chalk'),
      right: plain('sage'),
    })
    expect(doc.walls.w1).not.toHaveProperty('band')
    expect(doc.floors.f1).toEqual({
      ...versionFour().floors.f1,
      finish: { kind: 'oak', color: '#be9060' },
      sideFinish: plain('sage'),
      material: undefined,
      sidePaint: undefined,
    })
    expect(doc.floors.f1).not.toHaveProperty('material')
  })

  it.each([
    ['tile', '#e8dcc6'],
    ['stone', '#b7a68c'],
    ['concrete', '#c8bfae'],
  ])('keeps a %s floor in the colour its texture had', (material, color) => {
    const raw = versionFour()
    raw.floors.f1.material = material
    expect((parseDoc(JSON.stringify(raw)) as HouseDoc).floors.f1.finish).toEqual({ kind: material, color })
  })

  it('gives a modern window a black steel frame and a classic one a cream painted frame', () => {
    expect(migrated().openings.o1).toMatchObject({
      frame: { kind: 'metal', color: '#1f2226' },
      leaf: { kind: 'wood', color: '#b98a5e' },
    })
    const raw = versionFour()
    raw.openings.o1.style = 'classic'
    expect((parseDoc(JSON.stringify(raw)) as HouseDoc).openings.o1.frame).toEqual({ kind: 'painted', color: '#f6f1e7' })
  })

  it('gives columns and railings steel, and stairs oak', () => {
    const doc = migrated()
    expect(doc.columns.c1.finish).toEqual({ kind: 'metal', color: '#6e757d' })
    expect(doc.voids.v1.railingFinish).toEqual({
      kind: 'metal',
      color: '#6e757d',
    })
    expect(doc.stairs.s1.finish).toEqual({ kind: 'wood', color: '#be9060' })
  })

  it('gives a flat roof its tan membrane top and darker edge, and a gable shingles and chalk ends', () => {
    expect(migrated().roofs.r1).toMatchObject({
      slopes: { kind: 'membrane', color: '#b9ab97' },
      ends: plain('#a0927f'),
    })
    const raw = versionFour()
    raw.roofs.r1.style = 'gable'
    expect((parseDoc(JSON.stringify(raw)) as HouseDoc).roofs.r1).toMatchObject({
      slopes: { kind: 'shingle', color: '#9c5b3e' },
      ends: plain('chalk'),
    })
  })

  it.each([
    // ground 3 m, l2 2.7 m: a slab now sits on each level top a tall wall passes
    [4.5, 4.7],
    [5.7, 5.9],
    [3.2, 3.4],
  ])('raises a tall wall of %d m to %d m, one slab per level top it passes', (before, after) => {
    const raw = versionFour()
    raw.walls.w3.height = before
    expect((parseDoc(JSON.stringify(raw)) as HouseDoc).walls.w3.height).toBe(after)
  })

  it('leaves a tall wall that reaches a level as it is: it follows that level', () => {
    expect(migrated().walls.w2.heightTo).toBe('l2')
  })

  it('reads back unchanged once saved as version 12', () => {
    expect(parseDoc(JSON.stringify(migrated()))).toEqual(migrated())
  })
})

describe('parseDoc, v9 (SPEC v13)', () => {
  const read = (raw: unknown) => parseDoc(JSON.stringify(raw)) as HouseDoc
  type Raw = ReturnType<typeof valid> & { levels: Record<string, unknown>[] }

  it('reads a level base, and bottoms and a climb, leaving 0 bottoms out', () => {
    const raw = valid() as Raw
    raw.levels[1].base = 1.5
    set(raw.walls.w1, 'base', 0.45)
    set(raw.walls.w2, 'base', 0)
    set((raw.columns as Record<string, object>).c1, 'base', 0.3)
    set((raw.stairs as Record<string, object>).s1, 'climb', 1.5)
    const doc = read(raw)
    expect(doc.levels[1].base).toBe(1.5)
    expect(doc.walls.w1.base).toBe(0.45)
    expect(Object.hasOwn(doc.walls.w2, 'base')).toBe(false)
    expect(doc.columns.c1.base).toBe(0.3)
    expect(doc.stairs.s1.climb).toBe(1.5)
  })

  it('ignores the v9 fields in an older file', () => {
    const raw = { ...valid(), version: 8 } as Raw
    raw.levels[1].base = 1.5
    set(raw.walls.w1, 'base', 0.45)
    const doc = read(raw)
    expect(Object.hasOwn(doc.levels[1], 'base')).toBe(false)
    expect(Object.hasOwn(doc.walls.w1, 'base')).toBe(false)
  })

  it('refuses a level less than 0.5 m over the one below, but reads any bottom in range', () => {
    const close = valid() as Raw
    close.levels[1].base = 0.3
    expect(String(parseDoc(JSON.stringify(close)))).toMatch(/levels\.1\.base/)
    const odd = valid() as Raw
    set(odd.walls.w1, 'base', 0.07)
    // A repeat Up step (0.01 m spacing) or an old platform height can put a bottom off the 0.05 m step; it still loads.
    expect((read(odd)).walls.w1.base).toBe(0.07)
  })

  it('refuses levels out of order and a sunken floor off the ground', () => {
    const low = valid() as Raw
    low.levels[1].base = 0
    expect(parseDoc(JSON.stringify(low))).toBeInstanceOf(Error)
    // v24 (SPEC H2): a wall base above its level's bound (3 m less 0.3) is pulled in to the bound, not refused.
    const high = valid()
    set(high.walls.w1, 'base', 3.5)
    expect(read(high).walls.w1.base).toBe(2.7)
    const deep = valid()
    set((deep.floors as Record<string, object>).f1, 'height', -1.5)
    expect(parseDoc(JSON.stringify(deep))).toBeInstanceOf(Error)
  })

  it('lets a floor on the ground sink to 1.2 m', () => {
    const raw = valid()
    const floor = (raw.floors as Record<string, object>).f1
    set(floor, 'height', -0.4)
    expect(parseDoc(JSON.stringify(raw))).toBeInstanceOf(Error)
    set(floor, 'levelId', 'ground')
    expect(read(raw).floors.f1.height).toBe(-0.4)
  })
})

describe('parseDoc, v8 (SPEC v12)', () => {
  const read = (raw: unknown) => parseDoc(JSON.stringify(raw)) as HouseDoc

  it('reads a version 7 house as version 12 with no repeats and nothing else changed', () => {
    const raw = { ...valid(), version: 7 } as Record<string, unknown>
    drop(raw, 'repeats')
    const doc = read(raw)
    expect(doc.version).toBe(37)
    expect(doc.repeats).toEqual({})
    expect(doc.walls).toEqual(read(valid()).walls)
  })

  it('ignores the v8 fields in an older file', () => {
    const raw = { ...valid(), version: 7 }
    set(raw.walls.w1, 'thickness', 0.3)
    expect(Object.hasOwn(read(raw).walls.w1, 'thickness')).toBe(false)
  })

  it('holds a wall thickness and offset within their limits', () => {
    const raw = valid()
    set(raw.walls.w1, 'thickness', 2)
    set(raw.walls.w1, 'offset', 1)
    const wall = read(raw).walls.w1
    expect(wall.thickness).toBe(0.6)
    expect(wall.offset).toBe(0.3)
  })

  it('reads an opening depth and a stair plan, and leaves them out when absent', () => {
    const raw = valid()
    const doc = read(raw)
    for (const opening of Object.values(doc.openings)) expect(Object.hasOwn(opening, 'depth')).toBe(false)
    for (const stair of Object.values(doc.stairs)) expect(Object.hasOwn(stair, 'kind')).toBe(false)
    const [openingId] = Object.keys(raw.openings)
    set((raw.openings as Record<string, object>)[openingId], 'depth', 'left')
    expect(read(raw).openings[openingId].depth).toBe('left')
    set((raw.openings as Record<string, object>)[openingId], 'depth', 'sideways')
    expect(parseDoc(JSON.stringify(raw))).toBeInstanceOf(Error)
  })

  it('drops repeat members that are gone or already repeated, and repeats left empty', () => {
    const raw = valid()
    set(raw, 'repeats', {
      r1: { id: 'r1', members: [{ kind: 'wall', id: 'w1' }, { kind: 'wall', id: 'gone' }], along: { x: 1, y: 0, z: 0 }, count: 3 },
      r2: { id: 'r2', members: [{ kind: 'wall', id: 'w1' }], along: { x: 0, y: 0, z: 1 }, count: 2 },
    })
    const doc = read(raw)
    expect(doc.repeats).toEqual({ r1: { id: 'r1', members: [{ kind: 'wall', id: 'w1' }], along: { x: 1, y: 0, z: 0 }, count: 3 } })
  })

  it('refuses a repeat of more than 5000 copies', () => {
    const raw = valid()
    set(raw, 'repeats', {
      r1: { id: 'r1', members: [{ kind: 'wall', id: 'w1' }], along: { x: 1, y: 0, z: 0 }, count: 100, across: { x: 0, y: 1, z: 0 }, acrossCount: 51 },
    })
    expect(parseDoc(JSON.stringify(raw))).toBeInstanceOf(Error)
  })
})

describe('parseDoc', () => {
  it('returns a valid document unchanged', () => {
    expect(parseDoc(JSON.stringify(valid()))).toEqual({ ...valid(), version: 37 })
  })

  it('accepts an empty document', () => {
    expect(parseDoc(JSON.stringify(emptyDoc()))).toEqual(emptyDoc())
  })

  it.each(['not json', '', '42', 'null', '[]', '"house"'])('rejects the non-object %j', (text) => {
    expect(parseDoc(text)).toBeInstanceOf(Error)
  })

  const rejections: [string, (raw: Raw) => void, RegExp][] = [
    ['a missing version', (r) => drop(r, 'version'), /not a house/],
    ['a version of no build', (r) => set(r, 'version', 0.5), /not a house/],
    ['a later version', (r) => set(r, 'version', 38), /newer version/],
    ['a tall wall reaching no level', (r) => set(r.walls.w2, 'heightTo', 'nope'), /walls\.w2\.heightTo/],
    ['a tall wall height that is not a number', (r) => set(r.walls.w3, 'height', '4'), /walls\.w3\.height/],
    ['a floor without a height', (r) => drop(r.floors.f1, 'height'), /floors\.f1\.height/],
    [
      'an unknown platform side colour',
      (r) => set(r.floors.f1.sideFinish, 'color', 'gold'),
      /floors\.f1\.sideFinish\.color/,
    ],
    ['a platform without side finish', (r) => drop(r.floors.f1, 'sideFinish'), /floors\.f1\.sideFinish/],
    ['missing voids', (r) => drop(r, 'voids'), /voids/],
    [
      'a void with two points',
      (r) =>
        set(r.voids.v1, 'nodes', [
          { x: 0, z: 0 },
          { x: 1, z: 0 },
        ]),
      /voids\.v1\.nodes/,
    ],
    ['a void on no level', (r) => set(r.voids.v1, 'levelId', 'l9'), /voids\.v1\.levelId/],
    ['a void railing that is not a switch', (r) => set(r.voids.v1, 'railing', 'yes'), /voids\.v1\.railing/],
    ['missing levels', (r) => drop(r, 'levels'), /levels/],
    ['no levels', (r) => set(r, 'levels', []), /levels/],
    [
      'five levels',
      (r) =>
        set(
          r,
          'levels',
          [0, 1, 2, 3, 4].map((i) => ({
            id: i ? `l${i}` : 'ground',
            height: 3,
          })),
        ),
      /levels/,
    ],
    ['a first level that is not the ground', (r) => set(r.levels[0], 'id', 'base'), /levels\.0\.id/],
    ['two levels with one id', (r) => set(r.levels[1], 'id', 'ground'), /levels\.1\.id/],
    ['a level without a height', (r) => drop(r.levels[1], 'height'), /levels\.1\.height/],
    ['a wall on a level that does not exist', (r) => set(r.walls.w1, 'levelId', 'l9'), /walls\.w1\.levelId/],
    ['a floor without a level', (r) => drop(r.floors.f1, 'levelId'), /floors\.f1\.levelId/],
    ['a roof on an inherited key', (r) => set(r.roofs.r1, 'levelId', 'toString'), /roofs\.r1\.levelId/],
    ['a column on no level', (r) => set(r.columns.c1, 'levelId', null), /columns\.c1\.levelId/],
    ['missing stairs', (r) => drop(r, 'stairs'), /stairs/],
    ['a stair facing a fifth way', (r) => set(r.stairs.s1, 'dir', 4), /stairs\.s1\.dir/],
    ['a stair without a width', (r) => drop(r.stairs.s1, 'width'), /stairs\.s1\.width/],
    ['a stair on a level that does not exist', (r) => set(r.stairs.s1, 'levelId', 'l9'), /stairs\.s1\.levelId/],
    ['missing columns', (r) => drop(r, 'columns'), /columns/],
    ['missing walls', (r) => drop(r, 'walls'), /walls/],
    ['missing openings', (r) => drop(r, 'openings'), /openings/],
    ['missing floors', (r) => drop(r, 'floors'), /floors/],
    ['missing roofs', (r) => drop(r, 'roofs'), /roofs/],
    ['a collection that is an array', (r) => set(r, 'walls', []), /walls/],
    ['a record whose id differs from its key', (r) => set(r.walls.w1, 'id', 'other'), /walls\.w1\.id/],
    ['a wall end that is not a point', (r) => set(r.walls.w1, 'a', 3), /walls\.w1\.a/],
    ['a wall coordinate that is a string', (r) => set(r.walls.w1.b, 'x', '4'), /walls\.w1\.b\.x/],
    ['a wall without bulge', (r) => drop(r.walls.w1, 'bulge'), /bulge/],
    ['an unknown wall colour', (r) => set(r.walls.w1.finish.left, 'color', 'pink'), /walls\.w1\.finish\.left\.color/],
    ['a colour in upper case', (r) => set(r.walls.w1.finish.left, 'color', '#ABCDEF'), /finish\.left\.color/],
    ['a short hex colour', (r) => set(r.walls.w1.finish.left, 'color', '#abc'), /finish\.left\.color/],
    ['an unknown wall finish', (r) => set(r.walls.w1.finish.right, 'kind', 'marble'), /walls\.w1\.finish\.right\.kind/],
    ['a wall without finishes', (r) => drop(r.walls.w1, 'finish'), /walls\.w1\.finish/],
    ['a band without a height', (r) => drop(r.walls.w1.band.right, 'height'), /walls\.w1\.band\.right\.height/],
    [
      'a band with a floor finish',
      (r) => set(r.walls.w1.band.right.finish, 'kind', 'oak'),
      /band\.right\.finish\.kind/,
    ],
    ['an opening without a frame', (r) => drop(r.openings.o1, 'frame'), /openings\.o1\.frame/],
    ['a door leaf in stone', (r) => set(r.openings.o1.leaf, 'kind', 'stone'), /openings\.o1\.leaf\.kind/],
    ['a roof without slope finish', (r) => drop(r.roofs.r1, 'slopes'), /roofs\.r1\.slopes/],
    ['roof ends in shingle', (r) => set(r.roofs.r1.ends, 'kind', 'shingle'), /roofs\.r1\.ends\.kind/],
    ['a column without a finish', (r) => drop(r.columns.c1, 'finish'), /columns\.c1\.finish/],
    ['a carpet stair', (r) => set(r.stairs.s1.finish, 'kind', 'carpet'), /stairs\.s1\.finish\.kind/],
    ['a railing without a finish', (r) => drop(r.voids.v1, 'railingFinish'), /voids\.v1\.railingFinish/],
    ['missing room finishes', (r) => drop(r, 'rooms'), /rooms/],
    ['a room finish on no level', (r) => set(r.rooms.rm1, 'levelId', 'l9'), /rooms\.rm1\.levelId/],
    ['a room finish without a point', (r) => drop(r.rooms.rm1, 'at'), /rooms\.rm1\.at/],
    ['a room ceiling in oak', (r) => set(r.rooms.rm1.ceiling, 'kind', 'oak'), /rooms\.rm1\.ceiling\.kind/],
    ['missing custom colours', (r) => drop(r, 'customColors'), /customColors/],
    ['a palette name among the custom colours', (r) => set(r, 'customColors', ['sage']), /customColors\.0/],
    [
      'nine custom colours',
      (r) =>
        set(
          r,
          'customColors',
          Array.from({ length: 9 }, (_, i) => `#00000${i}`),
        ),
      /customColors/,
    ],
    ['an unknown opening fill', (r) => set(r.openings.o1, 'fill', 'hatch'), /fill/],
    ['an opening without a width', (r) => drop(r.openings.o1, 'width'), /openings\.o1\.width/],
    ['a non-numeric sill', (r) => set(r.openings.o1, 'sill', '1'), /sill/],
    ['an unknown window style', (r) => set(r.openings.o1, 'style', 'gothic'), /style/],
    ['thirteen panes across', (r) => set(r.openings.o1.panes, 'across', 13), /panes\.across/],
    ['zero panes down', (r) => set(r.openings.o1.panes, 'down', 0), /panes\.down/],
    ['half a pane', (r) => set(r.openings.o1.panes, 'across', 1.5), /panes\.across/],
    ['a non-numeric opening offset', (r) => set(r.openings.o1, 'offset', null), /offset/],
    ['a non-boolean flip', (r) => set(r.openings.o1, 'flip', 0), /flip/],
    ['an opening on a wall that does not exist', (r) => set(r.openings.o1, 'wallId', 'nope'), /wallId/],
    ['an opening on an inherited key', (r) => set(r.openings.o1, 'wallId', 'toString'), /wallId/],
    ['an unknown floor finish', (r) => set(r.floors.f1.finish, 'kind', 'lava'), /floors\.f1\.finish\.kind/],
    ['a floor with 2 nodes', (r) => void r.floors.f1.nodes.pop(), /floors\.f1\.nodes/],
    ['floor nodes that are not an array', (r) => set(r.floors.f1, 'nodes', {}), /floors\.f1\.nodes/],
    ['an unknown roof style', (r) => set(r.roofs.r1, 'style', 'dome'), /style/],
    ['a non-numeric pitch', (r) => set(r.roofs.r1, 'pitchDeg', '35'), /pitchDeg/],
    ['a non-boolean ridge flag', (r) => set(r.roofs.r1, 'ridgeAlongFirstEdge', 'yes'), /ridgeAlongFirstEdge/],
    ['a roof with 1 node', (r) => void r.roofs.r1.nodes.splice(1), /roofs\.r1\.nodes/],
    ['a roof with one bulge too few', (r) => void r.roofs.r1.bulges.pop(), /roofs\.r1\.bulges/],
    [
      'a 2-point roof with a straight edge',
      (r) => {
        r.roofs.r1.nodes.pop()
        r.roofs.r1.bulges = [1, 0]
      },
      /roofs\.r1\.bulges/,
    ],
    ['a roof without overhangs', (r) => drop(r.roofs.r1, 'overhangs'), /overhangs/],
    ['a roof with one overhang too few', (r) => void r.roofs.r1.overhangs.pop(), /roofs\.r1\.overhangs/],
    ['an overhang that is not a number', (r) => set(r.roofs.r1.overhangs, '1', 'wide'), /roofs\.r1\.overhangs\.1/],
    ['an overhang past the longest', (r) => set(r.roofs.r1.overhangs, '1', ROOF_OVERHANG_MAX + 0.1), /roofs\.r1\.overhangs\.1/],
    ['a negative overhang', (r) => set(r.roofs.r1.overhangs, '0', -0.1), /roofs\.r1\.overhangs\.0/],
    ['a roof without pitchDegB', (r) => drop(r.roofs.r1, 'pitchDegB'), /pitchDegB/],
    ['a roof without base offset', (r) => drop(r.roofs.r1, 'baseOffset'), /baseOffset/],
    ['a roof without slab thickness', (r) => drop(r.roofs.r1, 'slabThickness'), /slabThickness/],
    ['an unknown column section', (r) => set(r.columns.c1, 'section', 'hex'), /section/],
    ['a column without a height', (r) => drop(r.columns.c1, 'height'), /columns\.c1\.height/],
  ]

  it.each(rejections)('rejects %s with a message naming the field', (_name, change, message) => {
    const result = parseWith(change)
    expect(result).toBeInstanceOf(Error)
    expect((result as Error).message).toMatch(message)
  })

  it('accepts a round roof of 2 points joined by two curved edges', () => {
    const result = parseWith((r) => {
      r.roofs.r1.nodes.pop()
      r.roofs.r1.bulges = [1.5, 1.5]
      r.roofs.r1.overhangs = [0.6, 0.6]
      r.roofs.r1.style = 'cone'
    })
    expect(result).not.toBeInstanceOf(Error)
  })

  it('rejects numbers that are not finite', () => {
    const text = JSON.stringify(valid()).replace('"offset":1', '"offset":1e999')
    expect(parseDoc(text)).toBeInstanceOf(Error)
  })
})

function memoryStorage(initial: string | null = null) {
  let value = initial
  return {
    getItem: () => value,
    setItem: vi.fn((_key: string, next: string) => void (value = next)),
  }
}
const messages = () => useUI.getState().toasts.map((t) => t.message)
/** Storage keyed as the browser's is: each key holds its own value (memoryStorage gives every key the same one). */
function keyedStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => void items.set(key, value)),
    removeItem: vi.fn((key: string) => void items.delete(key)),
  }
}
const addFloor = (id: string) =>
  useHouse.getState().commit('Add floor', (draft) => {
    draft.floors[id] = {
      id,
      levelId: 'ground',
      nodes: [
        { x: 0, z: 0 },
        { x: 1, z: 0 },
        { x: 1, z: 1 },
      ],
      finish: DEFAULT_FINISH.floor(),
      height: 0,
      sideFinish: DEFAULT_FINISH.wall(),
    }
  })

describe('persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useHouse.getState().load(emptyDoc())
    useUI.setState({ toasts: [] })
  })
  afterEach(() => void vi.useRealTimers())

  it('loads the saved house on start', () => {
    const stop = initPersistence(memoryStorage(JSON.stringify(valid())))
    expect(useHouse.getState().doc).toEqual({ ...valid(), version: 37 })
    expect(useHouse.getState().canUndo).toBe(false)
    stop()
  })

  it('starts empty and says so when the saved house cannot be read', () => {
    const storage = memoryStorage('{oops')
    const stop = initPersistence(storage)
    expect(useHouse.getState().doc).toEqual(emptyDoc())
    // Hotfix: the unreadable text is copied aside first (core/parapet.test.ts); the house itself is not written.
    expect(messages()).toEqual(['Saved house could not be read: a copy was kept'])
    expect(storage.setItem).not.toHaveBeenCalledWith('house-builder:doc', expect.anything())
    stop()
  })

  it('saves once, 300 ms after the last change', () => {
    const storage = memoryStorage()
    const stop = initPersistence(storage)
    addFloor('a')
    vi.advanceTimersByTime(200)
    addFloor('b')
    vi.advanceTimersByTime(299)
    expect(storage.setItem).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    // v22: the save also notes its time in the project index; the house itself is written once.
    const houseWrites = storage.setItem.mock.calls.filter(([key]) => key === 'house-builder:doc')
    expect(houseWrites).toEqual([['house-builder:doc', docText(useHouse.getState().doc)]])
    stop()
  })

  it('numbers challenges among themselves, and reuses the lowest number a project no longer holds', () => {
    const storage = keyedStorage()
    const stop = initPersistence(storage)
    // Projects that are not challenges do not count towards a challenge's number.
    expect(newProject()).toBe(true)
    expect(newChallenge()).toBe(true)
    expect(newChallenge()).toBe(true)
    const names = () => readIndex(storage).projects.map((row) => row.name)
    expect(names()).toEqual(['My house', 'Project 2', 'Challenge 1', 'Challenge 2'])
    const first = readIndex(storage).projects.find((row) => row.name === 'Challenge 1')!
    expect(renameOne(first.id, 'Porch')).toBe(true)
    expect(newChallenge()).toBe(true)
    expect(names().at(-1)).toBe('Challenge 1')
    stop()
  })

  it('a storage that cannot be read: newChallenge says so and returns false, as newProject does', () => {
    const storage = keyedStorage()
    const stop = initPersistence(storage)
    storage.getItem = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    expect(() => newChallenge()).not.toThrow()
    expect(newChallenge()).toBe(false)
    expect(messages()).toEqual(['Could not save the house in this browser'])
    // The same toast as a new project gets from the same storage.
    useUI.setState({ toasts: [] })
    expect(newProject()).toBe(false)
    expect(messages()).toEqual(['Could not save the house in this browser'])
    stop()
  })

  it('keeps the document and toasts the reason when an imported file is bad', async () => {
    const before = useHouse.getState().doc
    expect(await importFile(new Blob(['{"version":38}']))).toBe(false)
    expect(useHouse.getState().doc).toBe(before)
    expect(messages()[0]).toMatch(/version/)
  })

  it('loads a good imported file', async () => {
    expect(await importFile(new Blob([JSON.stringify(valid())]))).toBe(true)
    expect(useHouse.getState().doc).toEqual({ ...valid(), version: 37 })
  })
})

describe('roofs in a version 5 and a version 6 house', () => {
  const fiveRoof = () => {
    const raw = valid() as unknown as Raw
    raw.version = 5
    const r1 = raw.roofs.r1
    drop(r1, 'overhangs')
    drop(r1, 'pitchDegB')
    set(r1, 'overhang', 0.6)
    return raw
  }

  it('gives a v5 roof its one overhang on every edge, and one pitch for both slopes', () => {
    const doc = parseDoc(JSON.stringify(fiveRoof())) as HouseDoc
    expect(doc.version).toBe(37)
    expect(doc.roofs.r1.overhangs).toEqual([0.6, 0.6, 0.6])
    expect(doc.roofs.r1.pitchDegB).toBe(doc.roofs.r1.pitchDeg)
    expect(doc.roofs.r1).not.toHaveProperty('overhang')
  })

  it('reads a v6 roof as saved: an overhang per edge and a pitch per slope', () => {
    const doc = parseDoc(JSON.stringify(valid())) as HouseDoc
    expect(doc.roofs.r1.overhangs).toEqual([0.6, 0.3, 0])
    expect(doc.roofs.r1.pitchDeg).toBe(35)
    expect(doc.roofs.r1.pitchDegB).toBe(42)
    expect(parseDoc(JSON.stringify(doc))).toEqual(doc)
  })

  it('ignores the overhangs a v5 file happens to carry', () => {
    const raw = fiveRoof()
    set(raw.roofs.r1, 'overhangs', 'wide')
    expect((parseDoc(JSON.stringify(raw)) as HouseDoc).roofs.r1.overhangs).toEqual([0.6, 0.6, 0.6])
  })
})

describe('parseDoc and the slab edge', () => {
  it('reads a save without the field as before, and gives it back unchanged', () => {
    const read = parseDoc(JSON.stringify(valid())) as HouseDoc
    expect(read).toEqual({ ...valid(), version: 37 })
    for (const level of read.levels) expect(Object.hasOwn(level, 'slabEdge')).toBe(false)
    expect(parseDoc(JSON.stringify(read))).toEqual(read)
  })
})

describe('parseDoc and free shapes (v7)', () => {
  const shapesOf = (change: (raw: Raw) => void) => (parseWith(change) as HouseDoc).shapes

  it('loads a v6 save with no shapes', () => {
    const raw = valid() as unknown as Raw
    set(raw, 'version', 6)
    drop(raw, 'shapes')
    const doc = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(doc.version).toBe(37)
    expect(doc.shapes).toEqual({})
  })

  it('pulls sizes back into 0.05..24 m', () => {
    const shapes = shapesOf((r) => set(r.shapes.s1, 'size', { x: 0.01, y: 30, z: 2 }))
    expect(shapes.s1.size).toEqual({ x: 0.05, y: 24, z: 2 })
  })

  it('drops a shape whose level is gone, keeping the house', () => {
    const shapes = shapesOf((r) => set(r.shapes.s1, 'levelId', 'l9'))
    expect(Object.keys(shapes)).toEqual(['s2'])
  })

  it('frees a shape whose wall is gone or stands on another level, keeping the shape', () => {
    expect(shapesOf((r) => set(r.shapes.s2.attach, 'wallId', 'gone')).s2).not.toHaveProperty('attach')
    expect(shapesOf((r) => set(r.walls.w1, 'levelId', 'l2')).s2).not.toHaveProperty('attach')
  })

  it('keeps an outline on a prism only', () => {
    const shapes = shapesOf((r) => set(r.shapes.s1, 'outline', r.shapes.s2.outline))
    expect(shapes.s1).not.toHaveProperty('outline')
    expect(shapes.s2.outline).toHaveLength(3)
  })

  const rejections: [string, (raw: Raw) => void, RegExp][] = [
    ['missing shapes', (r) => drop(r, 'shapes'), /shapes/],
    ['an id that is not its key', (r) => set(r.shapes.s1, 'id', 'x'), /shapes\.s1\.id/],
    ['an unknown kind', (r) => set(r.shapes.s1, 'kind', 'torus'), /shapes\.s1\.kind/],
    ['an unknown mode', (r) => set(r.shapes.s1, 'mode', 'union'), /shapes\.s1\.mode/],
    ['a lift that is not a number', (r) => set(r.shapes.s1, 'lift', '1'), /shapes\.s1\.lift/],
    ['a size that is not a number', (r) => set(r.shapes.s1.size, 'y', null), /shapes\.s1\.size\.y/],
    ['a turn that is not a number', (r) => set(r.shapes.s1.rotation, 'roll', 'x'), /shapes\.s1\.rotation\.roll/],
    ['a finish no wall can wear', (r) => set(r.shapes.s1.finish, 'kind', 'shingle'), /shapes\.s1\.finish\.kind/],
    ['a prism without an outline', (r) => drop(r.shapes.s2, 'outline'), /shapes\.s2\.outline/],
    ['a prism outline of two points', (r) => r.shapes.s2.outline.pop(), /shapes\.s2\.outline/],
    [
      'a prism outline that crosses itself',
      (r) =>
        set(r.shapes.s2, 'outline', [
          { x: 0, z: 0 },
          { x: 1, z: 1 },
          { x: 1, z: 0 },
          { x: 0, z: 1 },
        ]),
      /shapes\.s2\.outline/,
    ],
    ['an attach on an unknown side', (r) => set(r.shapes.s2.attach, 'side', 'top'), /shapes\.s2\.attach\.side/],
    ['an attach offset that is not a number', (r) => set(r.shapes.s2.attach, 'offset', '1'), /shapes\.s2\.attach\.offset/],
  ]
  it.each(rejections)('rejects %s', (_, change, message) => {
    const result = parseWith(change)
    expect(result).toBeInstanceOf(Error)
    expect((result as Error).message).toMatch(message)
  })
})

describe('parseDoc, v10 (SPEC v14)', () => {
  type Things = Record<string, Record<string, Record<string, unknown>>>
  const repeat = { id: 'rp', members: [{ kind: 'column', id: 'c1' }], along: { x: 1, y: 0, z: 0 }, count: 2 }

  it('keeps hidden and locked on a wall and a repeat, and reads them back unchanged', () => {
    const raw = valid() as unknown as Things
    Object.assign(raw.walls.w1, { hidden: true, locked: true })
    raw.repeats.rp = { ...repeat, hidden: true, locked: true }
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.walls.w1.hidden).toBe(true)
    expect(read.walls.w1.locked).toBe(true)
    expect(read.repeats.rp).toEqual({ ...repeat, hidden: true, locked: true })
    expect(read).toEqual({ ...raw, version: 37 })
    expect(parseDoc(JSON.stringify(read))).toEqual(read)
  })

  it('leaves hidden: false out', () => {
    const read = parseWith((raw) => Object.assign((raw as unknown as Things).walls.w1, { hidden: false, locked: false })) as HouseDoc
    expect(Object.hasOwn(read.walls.w1, 'hidden')).toBe(false)
    expect(Object.hasOwn(read.walls.w1, 'locked')).toBe(false)
  })

  it.each([
    ['walls', 'w1'],
    ['openings', 'o1'],
    ['floors', 'f1'],
    ['roofs', 'r1'],
    ['columns', 'c1'],
    ['stairs', 's1'],
    ['voids', 'v1'],
    ['shapes', 's1'],
  ])('refuses %s.%s.hidden that is not true or false', (kind, id) => {
    const result = parseWith((raw) => Object.assign((raw as unknown as Things)[kind][id], { hidden: 'yes' }))
    expect(result).toBeInstanceOf(Error)
    expect((result as Error).message).toBe(`${kind}.${id}.hidden must be true or false`)
  })

  it('ignores hidden and locked in a v9 file: they are v10 fields', () => {
    const raw = { ...valid(), version: 9 } as unknown as Things
    Object.assign(raw.walls.w1, { hidden: true, locked: true })
    raw.repeats.rp = { ...repeat, hidden: 'yes' }
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.version).toBe(37)
    expect(Object.hasOwn(read.walls.w1, 'hidden')).toBe(false)
    expect(Object.hasOwn(read.walls.w1, 'locked')).toBe(false)
    expect(Object.hasOwn(read.repeats.rp, 'hidden')).toBe(false)
  })

  it.each([9, 10])('cuts a v%i stair that would climb through the floor above down to reach it (Q23)', (version) => {
    const raw = { ...valid(), version } as unknown as Things
    // The ground is 3 m tall, so the floor above is 3.2 m up; 0.3 + 3.5 would pass it.
    Object.assign(raw.stairs.s1, { base: 0.3, climb: 3.5 })
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.stairs.s1.base).toBe(0.3)
    expect(Object.hasOwn(read.stairs.s1, 'climb')).toBe(false)
  })

  it('keeps a climb on the top level: no floor above, so nothing to reach (v14 rule 22)', () => {
    // l2 is the top level, 2.7 m, so its stair's floor above does not exist: 3.6 m stays as it is.
    const raw = { ...valid(), version: 10 } as unknown as Things
    Object.assign(raw.stairs.s1, { levelId: 'l2', climb: 3.6 })
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.stairs.s1.climb).toBe(3.6)
  })

  it('keeps a climb that reaches no further than the floor above', () => {
    const read = parseWith((raw) => Object.assign((raw as unknown as Things).stairs.s1, { base: 0.3, climb: 2.9 })) as HouseDoc
    expect(read.stairs.s1.climb).toBe(2.9)
  })
})

describe('parseDoc, v11 (SPEC v15)', () => {
  type Things = Record<string, Record<string, Record<string, unknown>>>
  const trim = { kind: 'painted', color: 'chalk' }
  const railing = (id: string, kind: string, nodes: { x: number; z: number }[], over: Record<string, unknown> = {}) => ({
    id,
    levelId: 'ground',
    nodes,
    kind,
    height: 1,
    finish: trim,
    ...over,
  })
  const roofOf = (id: string, style: string, nodes: { x: number; z: number }[], over: Record<string, unknown> = {}) => ({
    id,
    levelId: 'ground',
    nodes,
    bulges: nodes.map(() => 0),
    style,
    pitchDeg: 30,
    pitchDegB: 30,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0.3),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...over,
  })
  // A v11 house: a railing of each kind, a stair with handrails on both sides, a wall up to the roof, an L-shaped
  // hip roof and a shed roof with its high edge.
  const v11 = () => {
    const raw = valid() as unknown as Things
    raw.railings = {
      b1: railing('b1', 'bars', [{ x: 0, z: 5 }, { x: 3, z: 5 }]),
      g1: railing('g1', 'glass', [{ x: 0, z: 6 }, { x: 2, z: 6 }, { x: 2, z: 8 }], { hidden: true }),
      p1: railing('p1', 'solid', [{ x: 4, z: 5 }, { x: 4, z: 8 }], { base: 0.5, locked: true }),
    }
    raw.stairs = {
      st1: { id: 'st1', levelId: 'ground', at: { x: 1, z: 1 }, dir: 1, width: 1, finish: { kind: 'wood', color: 'chalk' }, handrail: 'both' },
    }
    raw.walls.w3.toRoof = true
    raw.roofs = {
      hip: roofOf('hip', 'hip', [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 4 }, { x: 0, z: 4 }]),
      shed: roofOf('shed', 'shed', [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }], { highEdge: 2 }),
    }
    return raw
  }
  const parseV11 = (change: (raw: Things) => void) => {
    const raw = v11()
    change(raw)
    return parseDoc(JSON.stringify(raw))
  }

  it('round-trips every v11 field: railings of each kind, handrails, toRoof walls, hip and shed roofs', () => {
    const raw = v11()
    expect(parseDoc(JSON.stringify(raw))).toEqual({ ...raw, version: 37 })
  })

  it('reads a v10 file with no railings as before, with none', () => {
    const old: Record<string, unknown> = { ...valid(), version: 10 }
    delete old.railings
    expect(parseDoc(JSON.stringify(old))).toEqual({ ...valid(), version: 37 })
  })

  it('pulls a railing height into 0.3..1.5', () => {
    const tall = parseV11((raw) => Object.assign(raw.railings.b1, { height: 3 })) as HouseDoc
    const low = parseV11((raw) => Object.assign(raw.railings.b1, { height: 0.1 })) as HouseDoc
    expect(tall.railings.b1.height).toBe(1.5)
    expect(low.railings.b1.height).toBe(0.3)
  })

  it('drops a railing with fewer than 2 points, and one on a level that is gone', () => {
    const short = parseV11((raw) => set(raw.railings.b1, 'nodes', [{ x: 0, z: 5 }])) as HouseDoc
    const lost = parseV11((raw) => set(raw.railings.b1, 'levelId', 'nope')) as HouseDoc
    expect(Object.keys(short.railings)).toEqual(['g1', 'p1'])
    expect(Object.keys(lost.railings)).toEqual(['g1', 'p1'])
  })

  it('refuses a railing kind it does not know, and a handrail that is not a side', () => {
    const kind = parseV11((raw) => set(raw.railings.b1, 'kind', 'mesh'))
    const handrail = parseV11((raw) => set(raw.stairs.st1, 'handrail', 'top'))
    expect(kind).toBeInstanceOf(Error)
    expect((kind as Error).message).toMatch(/kind/)
    expect(handrail).toBeInstanceOf(Error)
    expect((handrail as Error).message).toMatch(/handrail/)
  })

  it('leaves toRoof out when false, and refuses a toRoof that is not true or false', () => {
    const off = parseV11((raw) => set(raw.walls.w3, 'toRoof', false)) as HouseDoc
    const bad = parseV11((raw) => set(raw.walls.w3, 'toRoof', 'yes'))
    expect(Object.hasOwn(off.walls.w3, 'toRoof')).toBe(false)
    expect(bad).toBeInstanceOf(Error)
    expect((bad as Error).message).toMatch(/toRoof/)
  })

  it('leaves a high edge out of range, and keeps one within the roof\'s edges', () => {
    const past = parseV11((raw) => set(raw.roofs.shed, 'highEdge', 4)) as HouseDoc
    const last = parseV11((raw) => set(raw.roofs.shed, 'highEdge', 3)) as HouseDoc
    expect(Object.hasOwn(past.roofs.shed, 'highEdge')).toBe(false)
    expect(last.roofs.shed.highEdge).toBe(3)
  })

  it('refuses the new roof styles in a v10 file', () => {
    const raw = v11()
    set(raw, 'version', 10)
    const result = parseDoc(JSON.stringify(raw))
    expect(result).toBeInstanceOf(Error)
    expect((result as Error).message).toMatch(/style/)
  })
})

describe('parseDoc, v12 (SPEC v16)', () => {
  type Things = Record<string, Record<string, Record<string, unknown>>>
  const things = (raw: Raw) => raw as unknown as Things
  const pane = { across: 1, down: 1 }
  const opening = (patch: Record<string, unknown>) => ({
    wallId: 'w1',
    offset: 2.5,
    flip: false,
    width: 1,
    height: 2,
    sill: 0.2,
    fill: 'glass',
    style: 'modern',
    panes: pane,
    frame: { kind: 'wood', color: '#123abc' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...patch,
  })
  const layer = (kind: string, patch: Record<string, unknown> = {}) => ({
    kind,
    gap: 0.05,
    depth: 0.1,
    size: 0.05,
    spacing: 0.15,
    finish: { kind: 'painted', color: '#f6f1e7' },
    ...patch,
  })
  const solid = (id: string, mode: 'solid' | 'cut', join?: string) => ({
    id,
    levelId: 'ground',
    kind: 'box',
    mode,
    at: { x: 1, z: 1 },
    lift: 0,
    size: { x: 1, y: 1, z: 1 },
    rotation: { yaw: 0, pitch: 0, roll: 0 },
    finish: plaster('chalk'),
    ...(join === undefined ? {} : { join }),
  })

  it('round-trips every v12 field: arches with a rise, round windows, facades on each face, joined shapes', () => {
    const raw = valid()
    things(raw).openings.o2 = opening({ id: 'o2', shape: 'arch', rise: 0.4, width: 1, height: 2, sill: 0, offset: 2.5, fill: 'none' })
    things(raw).openings.o3 = opening({ id: 'o3', wallId: 'w2', shape: 'round', width: 1.5, height: 1.5, sill: 1, offset: 1 })
    things(raw).walls.w1.facade = { left: layer('louvreV', { overOpenings: true }), right: layer('boards') }
    things(raw).walls.w2.facade = { left: layer('louvreH'), right: layer('screen') }
    things(raw).shapes = { s1: solid('s1', 'solid', 'j'), s2: solid('s2', 'solid', 'j') }
    expect(parseDoc(JSON.stringify(raw))).toEqual({ ...raw, version: 37 })
  })

  it('pulls an arch rise of 5 on a 1 × 2 arch to 0.5, the half width', () => {
    const raw = valid()
    things(raw).openings.o2 = opening({ id: 'o2', shape: 'arch', rise: 5, width: 1, height: 2, offset: 2.5 })
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.openings.o2.rise).toBe(0.5)
  })

  it('reads a round 1 × 2 window as 1 × 1, its height the same as its width', () => {
    const raw = valid()
    things(raw).openings.o2 = opening({ id: 'o2', shape: 'round', width: 1, height: 2, offset: 2.5 })
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.openings.o2).toMatchObject({ shape: 'round', width: 1, height: 1 })
  })

  it('pulls a round width into its limits', () => {
    const raw = valid()
    things(raw).openings.o2 = opening({ id: 'o2', shape: 'round', width: 9, height: 1, offset: 2.5 })
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.openings.o2).toMatchObject({ width: 3, height: 3 })
  })

  it('drops a rise on a rectangle, and keeps no shape it does not know', () => {
    const raw = valid()
    things(raw).openings.o2 = opening({ id: 'o2', rise: 0.3, offset: 2.5 })
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.openings.o2).not.toHaveProperty('rise')
    expect(read.openings.o2).not.toHaveProperty('shape')
    things(raw).openings.o2 = opening({ id: 'o2', shape: 'hexagon', offset: 2.5 })
    const result = parseDoc(JSON.stringify(raw))
    expect(result).toBeInstanceOf(Error)
    expect((result as Error).message).toMatch(/shape/)
  })

  it('pulls a facade’s numbers into their limits, and drops a side whose kind it does not know', () => {
    const raw = valid()
    things(raw).walls.w1.facade = { left: layer('louvreV', { size: 5, spacing: 0.01, gap: 9, depth: 0 }), right: layer('wave') }
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.walls.w1.facade).toEqual({
      // v36: the gap reaches 1 m.
      left: { kind: 'louvreV', gap: 1, depth: 0.02, size: 0.3, spacing: 0.31, finish: { kind: 'painted', color: '#f6f1e7' } },
    })
  })

  it('drops a join held by one solid shape, and a join on a cut; a join of two solids stays', () => {
    const raw = valid()
    things(raw).shapes = {
      s1: solid('s1', 'solid', 'a'),
      s2: solid('s2', 'solid', 'b'),
      s3: solid('s3', 'cut', 'b'),
      s4: solid('s4', 'solid', 'c'),
      s5: solid('s5', 'solid', 'c'),
    }
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.shapes.s1).not.toHaveProperty('join')
    expect(read.shapes.s2).not.toHaveProperty('join')
    expect(read.shapes.s3).not.toHaveProperty('join')
    expect(read.shapes.s4.join).toBe('c')
    expect(read.shapes.s5.join).toBe('c')
  })

  it('reads a version 11 file with no shapes, rises, facades or joins, as before', () => {
    const raw = { ...valid(), version: 11 } as unknown as Things
    raw.openings.o1 = { ...raw.openings.o1, shape: 'arch', rise: 0.4 }
    raw.walls.w1 = { ...raw.walls.w1, facade: { left: layer('louvreV') } }
    raw.shapes = { s1: solid('s1', 'solid', 'j'), s2: solid('s2', 'solid', 'j') }
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(read.version).toBe(37)
    expect(read.openings.o1).not.toHaveProperty('shape')
    expect(read.openings.o1).not.toHaveProperty('rise')
    expect(read.walls.w1).not.toHaveProperty('facade')
    expect(read.shapes.s1).not.toHaveProperty('join')
  })
})

describe('parseDoc on a version 13 house (SPEC v17)', () => {
  const rect = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 3 },
    { x: 0, z: 3 },
  ]
  const roof = (id: string, style: string, extra: Record<string, unknown> = {}) => ({
    id,
    levelId: 'ground',
    nodes: rect,
    bulges: [0, 0, 0, 0],
    style,
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'clayTile', color: 'clay' },
    ends: plaster('chalk'),
    ...extra,
  })
  const dormer = (id: string, style: string, extra: Record<string, unknown> = {}) => ({
    id,
    at: { x: 2, z: 0 },
    width: 1.4,
    frontHeight: 1.3,
    style,
    pitchDeg: 40,
    windowStyle: 'classic',
    panes: { across: 1, down: 1 },
    finish: plaster('chalk'),
    roofFinish: { kind: 'metal', color: 'sky' },
    ...extra,
  })
  const lowWall = (low: number | undefined, extra: Record<string, unknown> = {}) => ({
    id: 'w4',
    levelId: 'ground',
    a: { x: 0, z: 4 },
    b: { x: 0, z: 0 },
    bulge: 0,
    finish: { left: plaster('chalk'), right: plaster('chalk') },
    low,
    ...extra,
  })
  /** the valid house, with these roofs added and a low wall w4 (or another wall) */
  const house = (roofs: Record<string, unknown>, wall: Record<string, unknown> = lowWall(1.1), version = 13) => ({
    ...valid(),
    version,
    roofs: { ...valid().roofs, ...roofs },
    walls: { ...valid().walls, w4: wall },
  })
  const parsed = (raw: unknown) => parseDoc(JSON.stringify(raw)) as HouseDoc

  it('reads every v17 field of a version 13 house back unchanged', () => {
    const r2 = roof('r2', 'gable', {
      ceiling: 'flat',
      ceilingFinish: plaster('linen'),
      beams: { spacing: 0.6, size: 0.08, finish: { kind: 'wood', color: 'sand' } },
    })
    const r3 = roof('r3', 'mansard', {
      breakHeight: 2.2,
      dormers: [dormer('d1', 'gable'), dormer('d2', 'shed', { at: { x: 3, z: 0 }, pitchDeg: 25 })],
    })
    const doc = parsed(house({ r2, r3 }))
    expect(doc.version).toBe(37)
    expect(doc.roofs.r2).toEqual(r2)
    expect(doc.roofs.r3).toEqual(r3)
    expect(doc.walls.w4).toEqual(lowWall(1.1))
  })

  it('pulls a low wall into LOW_WALL_MIN..its level height', () => {
    expect(parsed(house({}, lowWall(0.1))).walls.w4.low).toBe(0.3)
    expect(parsed(house({}, lowWall(9))).walls.w4.low).toBe(3)
  })

  it('keeps a low wall alone: height, heightTo and toRoof go with it', () => {
    const wall = parsed(house({}, lowWall(1.1, { height: 2, heightTo: 'l2', toRoof: true }))).walls.w4
    expect(wall.low).toBe(1.1)
    expect(wall).not.toHaveProperty('height')
    expect(wall).not.toHaveProperty('heightTo')
    expect(wall).not.toHaveProperty('toRoof')
  })

  it('pulls a low wall up to the highest opening head on it, and makes it a full wall when that reaches its level', () => {
    const withOpening = (low: number, sill: number, height: number) => {
      const raw = house({}, lowWall(low))
      const [first] = Object.values(raw.openings) as Record<string, unknown>[]
      return { ...raw, openings: { ...raw.openings, o4: { ...first, id: 'o4', wallId: 'w4', offset: 2, sill, height } } }
    }
    // a 2.1 m door on a 1.0 low wall of a 3 m level
    expect(parsed(withOpening(1, 0, 2.1)).walls.w4.low).toBe(2.1)
    expect(parsed(withOpening(1, 0.2, 0.6)).walls.w4.low).toBe(1)
    expect(parsed(withOpening(1, 1, 2)).walls.w4).not.toHaveProperty('low')
  })

  it('drops a dormer of a style other than gable or shed, or one out of its size limits, and keeps the rest', () => {
    const r3 = roof('r3', 'mansard', { dormers: [dormer('d1', 'eyebrow'), dormer('d2', 'gable', { width: 9 }), dormer('d3', 'shed')] })
    expect(parsed(house({ r3 })).roofs.r3.dormers?.map((d) => d.id)).toEqual(['d3'])
  })

  it('leaves the dormers key out of a roof with no valid dormer', () => {
    const r3 = roof('r3', 'gable', { dormers: [dormer('d1', 'eyebrow')] })
    expect(parsed(house({ r3 })).roofs.r3).not.toHaveProperty('dormers')
  })

  it('drops a break on a roof that is not a mansard, and pulls a mansard break into its limits', () => {
    const doc = parsed(house({ r2: roof('r2', 'gable', { breakHeight: 2 }), r3: roof('r3', 'mansard', { breakHeight: 9 }) }))
    expect(doc.roofs.r2).not.toHaveProperty('breakHeight')
    expect(doc.roofs.r3.breakHeight).toBe(6)
    expect(parsed(house({ r3: roof('r3', 'mansard') })).roofs.r3).not.toHaveProperty('breakHeight')
  })

  it('drops a ceiling that is not flat, and beams out of their limits', () => {
    const r2 = roof('r2', 'gable', { ceiling: 'open', beams: { spacing: 5, size: 0.08, finish: { kind: 'wood', color: 'sand' } } })
    const doc = parsed(house({ r2 }))
    expect(doc.roofs.r2).not.toHaveProperty('ceiling')
    expect(doc.roofs.r2).not.toHaveProperty('beams')
  })

  it('reads a version 12 house with none of the v17 fields', () => {
    const r2 = roof('r2', 'gable', { ceiling: 'flat', beams: { spacing: 0.6, size: 0.08, finish: { kind: 'wood', color: 'sand' } }, dormers: [dormer('d1', 'gable')] })
    const doc = parsed(house({ r2 }, lowWall(1.1), 12))
    expect(doc.roofs.r2).not.toHaveProperty('ceiling')
    expect(doc.roofs.r2).not.toHaveProperty('beams')
    expect(doc.roofs.r2).not.toHaveProperty('dormers')
    expect(doc.walls.w4).not.toHaveProperty('low')
  })

  it('reads a mansard’s upper pitch back unchanged, and pulls it into the pitches a roof may have', () => {
    const r3 = roof('r3', 'mansard', { pitchDegUpper: 25 })
    expect(parsed(house({ r3 })).roofs.r3).toEqual(r3)
    expect(parsed(house({ r3: roof('r3', 'mansard', { pitchDegUpper: 80 }) })).roofs.r3.pitchDegUpper).toBe(60)
    expect(parsed(house({ r3: roof('r3', 'mansard', { pitchDegUpper: 2 }) })).roofs.r3.pitchDegUpper).toBe(ROOF_PITCH_MIN)
  })

  it('opens a roof at the lowest pitch and the longest overhang as it was saved (SPEC v56 rule 18)', () => {
    const r2 = roof('r2', 'gable', { pitchDeg: ROOF_PITCH_MIN, pitchDegB: ROOF_PITCH_MIN, overhangs: [ROOF_OVERHANG_MAX, 0.3, ROOF_OVERHANG_MAX, 0] })
    expect(parsed(house({ r2 })).roofs.r2).toEqual(r2)
  })

  it('drops an upper pitch on a roof that is not a mansard', () => {
    expect(parsed(house({ r2: roof('r2', 'gable', { pitchDegUpper: 25 }) })).roofs.r2).not.toHaveProperty('pitchDegUpper')
  })

  it('reads a mansard’s lower pitch up to MANSARD_PITCH_MAX, and a gable’s as before', () => {
    expect(parsed(house({ r3: roof('r3', 'mansard', { pitchDeg: 72 }) })).roofs.r3.pitchDeg).toBe(72)
    expect(parsed(house({ r3: roof('r3', 'mansard', { pitchDeg: 80 }) })).roofs.r3.pitchDeg).toBe(75)
    expect(parsed(house({ r3: roof('r3', 'mansard', { pitchDeg: 2 }) })).roofs.r3.pitchDeg).toBe(ROOF_PITCH_MIN)
    expect(parsed(house({ r2: roof('r2', 'gable', { pitchDeg: 80 }) })).roofs.r2.pitchDeg).toBe(80)
  })

  it('refuses a mansard in a version 12 house', () => {
    expect(parseDoc(JSON.stringify(house({ r3: roof('r3', 'mansard') }, lowWall(undefined), 12)))).toBeInstanceOf(Error)
  })
})

describe('parseDoc on a version 14 house (SPEC v18): furniture', () => {
  const piece = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    levelId: 'ground',
    kind: 'sofa-l',
    at: { x: 1.5, z: -2 },
    rotationDeg: 90,
    width: 2.6,
    depth: 1.6,
    height: 0.85,
    ...extra,
  })
  const house = (furniture: Record<string, unknown>, version = 14) => ({ ...valid(), version, furniture })
  const parsed = (raw: unknown) => parseDoc(JSON.stringify(raw)) as HouseDoc

  it('round-trips every field', () => {
    const full = piece('f1', {
      mirrored: true,
      base: 0.2,
      finish: { kind: 'painted', color: 'sage' },
      hidden: true,
      locked: true,
    })
    const run = piece('f2', {
      kind: 'kitchen-run',
      width: 3,
      depth: 0.6,
      height: 0.9,
      marks: [
        { kind: 'sink', at: 0.6 },
        { kind: 'hob', at: 2.2 },
      ],
    })
    const doc = parsed(house({ f1: full, f2: run }))
    expect(doc.version).toBe(37)
    expect(doc.furniture).toEqual({ f1: full, f2: run })
    expect(parsed(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
  })

  it('pulls sizes, place and turn into range', () => {
    const doc = parsed(house({ f1: piece('f1', { width: 0.01, depth: 9, height: 4, at: { x: 40, z: -40 }, rotationDeg: -90, base: -1 }) }))
    expect(doc.furniture.f1).toMatchObject({ width: 0.05, depth: 6, height: 3, at: { x: 12, z: -12 }, rotationDeg: 270 })
    // v19: a v14 file keeps the old clamp and the 24 m lot; in a v15 file the lot grows to fit, and past 60 m the centre is pulled in.
    expect(doc.lot).toEqual({ w: 24, d: 24 })
    const v15 = parsed(house({ f1: piece('f1', { at: { x: 40, z: -40 } }) }, 15))
    expect(v15.furniture.f1.at).toEqual({ x: 30, z: -30 })
    expect(v15.lot).toEqual({ w: 60, d: 60 })
    expect(doc.furniture.f1.base).toBeUndefined()
    expect(parsed(house({ f1: piece('f1', { rotationDeg: 720 }) })).furniture.f1.rotationDeg).toBe(0)
    // A wall cabinet stands at 1.45, so the base stops at the height limit, not a platform's.
    expect(parsed(house({ f1: piece('f1', { base: 1e9 }) })).furniture.f1.base).toBe(3)
    expect(parsed(house({ f1: piece('f1', { base: 1.45 }) })).furniture.f1.base).toBe(1.45)
  })

  it('takes a furniture repeat member from v14 only: a v13 file naming one is refused', () => {
    const repeats = { p: { id: 'p', members: [{ kind: 'furniture', id: 'f1' }], along: { x: 2, y: 0, z: 0 }, count: 2 } }
    expect(parsed({ ...house({ f1: piece('f1') }), repeats }).repeats.p.members).toEqual([{ kind: 'furniture', id: 'f1' }])
    expect(parseDoc(JSON.stringify({ ...house({ f1: piece('f1') }, 13), repeats }))).toBeInstanceOf(Error)
  })

  it('keeps only true flags, and drops a bad finish', () => {
    const doc = parsed(house({ f1: piece('f1', { mirrored: false, finish: { kind: 'velvet', color: 'sage' } }) }))
    expect(doc.furniture.f1).toEqual(piece('f1'))
  })

  it('keeps marks on a kitchen run only, pulls them onto it, and drops bad ones', () => {
    const marks = [{ kind: 'sink', at: 5 }, { kind: 'oven', at: 1 }, { kind: 'hob', at: 'x' }, { kind: 'hob', at: -1 }]
    const doc = parsed(house({ run: piece('run', { kind: 'kitchen-run', width: 2, marks }), sofa: piece('sofa', { marks }) }))
    expect(doc.furniture.run.marks).toEqual([
      { kind: 'sink', at: 2 },
      { kind: 'hob', at: 0 },
    ])
    expect(doc.furniture.sofa.marks).toBeUndefined()
  })

  it('keeps a kind it does not know', () => {
    expect(parsed(house({ f1: piece('f1', { kind: 'hammock' }) })).furniture.f1.kind).toBe('hammock')
  })

  it('drops a piece whose level is gone, and refuses one without a kind', () => {
    expect(parsed(house({ f1: piece('f1', { levelId: 'nope' }) })).furniture).toEqual({})
    expect(parseDoc(JSON.stringify(house({ f1: piece('f1', { kind: 3 }) })))).toBeInstanceOf(Error)
  })

  it('reads a version 13 file with furniture: {} and otherwise the same', () => {
    const v13 = { ...valid(), version: 13 } as Record<string, unknown>
    delete v13.furniture
    const read = parsed(v13)
    expect(read).toEqual({ ...parsed({ ...valid(), furniture: {} }), version: 37 })
    expect(read.furniture).toEqual({})
    // A v13 file's furniture field, if any, is not read: v13 had none.
    expect(parsed({ ...v13, furniture: { f1: piece('f1') } }).furniture).toEqual({})
  })

  it('a new house is version 14 with no furniture', () => {
    expect(emptyDoc()).toMatchObject({ version: 37, furniture: {} })
  })
})
