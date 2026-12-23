// Every pitched roof's geometry as it is today, on 0.15 walls (R2 T0): the later R2 pieces must keep these numbers
// exactly, so a roof on 0.15 walls never changes. Generated from the current code with UPDATE_PITCHED_BASELINE=1; a
// normal run only compares. Numbers are rounded to 1e-9 so float noise does not flap; everything else is as drawn.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { levelTop } from '../../core/levels'
import type { Dormer, HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { beamsOf } from './beams'
import { apexArrow, baseArrow, radiusArrow, ridgeArrow, sideArrow, thicknessArrow, wedgeArrow } from './arrows'
import { dormerFootprints, dormerParts, fittedDormers } from './dormers'
import { fitDormer, newDormer } from './dormerEdit'
import { edgeSupports } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { defaultBeams, flatCeilingRooms } from './roofCeiling'
import { isPitched, reachFromOutline, roofCutPieces, roofGeometry } from './roofGeometry'
import { raisedRuns } from './raised'
import { roofCreases, roofSurfaceAt } from './surface'
import { raisedTop } from '../walls/toRoof'
import { PITCHED_BASELINE } from './pitchedBaseline.data'

const GENERATE = process.env.UPDATE_PITCHED_BASELINE === '1'
const DATA_PATH = fileURLToPath(new URL('./pitchedBaseline.data.ts', import.meta.url))

/** Rounded so float noise cannot flap, and -0 reads as 0 (the snapshot is taken through JSON). */
const round = (value: unknown): unknown => {
  if (typeof value === 'number') return Math.round(value * 1e9) / 1e9 + 0
  if (Array.isArray(value)) return value.map(round)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)]))
  return value
}

/** The wall variants: thickness unset, set to 0.15, and no walls at all. */
type Variant = 'unset' | 'set' | 'none'
const VARIANTS: Variant[] = ['unset', 'set', 'none']

const at = (x: number, z: number): Vec2 => ({ x, z })
const RECT = [at(0, 0), at(6, 0), at(6, 4), at(0, 4)]
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]
const BIG = [at(0, 0), at(10, 0), at(10, 8), at(0, 8)]
const ROUND = [at(-3, 0), at(3, 0)]

interface Case {
  name: string
  nodes: Vec2[]
  bulges: number[]
  style: RoofShape['style']
  pitchDeg: number
  pitchDegB?: number
  overhangs: number[]
  patch?: Partial<RoofShape>
  /** a dormer fitted at this plan point */
  dormer?: Vec2
  beams?: boolean
  ceiling?: boolean
  /** the index of the edge whose wall rises to the roof */
  raise?: number
}

const all = (n: number, v: number) => Array.from({ length: n }, () => v)

const CASES: Case[] = [
  { name: 'gable', nodes: RECT, bulges: all(4, 0), style: 'gable', pitchDeg: 40, pitchDegB: 30, overhangs: [0.3, 0.2, 0.4, 0.1], dormer: at(3, 3.5), beams: true, raise: 1 },
  { name: 'shed', nodes: RECT, bulges: all(4, 0), style: 'shed', pitchDeg: 20, pitchDegB: 20, overhangs: all(4, 0.3), patch: { highEdge: 1 }, beams: true },
  { name: 'butterfly', nodes: RECT, bulges: all(4, 0), style: 'butterfly', pitchDeg: 25, pitchDegB: 40, overhangs: all(4, 0.3), beams: true },
  { name: 'hip', nodes: L, bulges: all(6, 0), style: 'hip', pitchDeg: 35, pitchDegB: 35, overhangs: all(6, 0.3), ceiling: true, raise: 0 },
  { name: 'hipBox', nodes: BIG, bulges: all(4, 0), style: 'hip', pitchDeg: 35, pitchDegB: 35, overhangs: all(4, 0.3), dormer: at(5, 2) },
  { name: 'mansard', nodes: BIG, bulges: all(4, 0), style: 'mansard', pitchDeg: 60, pitchDegB: 60, overhangs: all(4, 0.3), patch: { breakHeight: 1.5, pitchDegUpper: 20 }, dormer: at(5, 1) },
  { name: 'cone', nodes: ROUND, bulges: [1, 1], style: 'cone', pitchDeg: 35, pitchDegB: 35, overhangs: all(2, 0.3) },
]

/** The walls under each edge of a roof's outline, in the variant. */
function wallsUnder(c: Case, variant: Variant): Record<string, Wall> {
  const walls: Record<string, Wall> = {}
  if (variant === 'none') return walls
  c.nodes.forEach((a, i) => {
    const b = c.nodes[(i + 1) % c.nodes.length]
    const wall: Wall = {
      id: `w${i}`,
      levelId: 'ground',
      a: { ...a },
      b: { ...b },
      bulge: c.bulges[i],
      finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
    }
    if (variant === 'set') wall.thickness = 0.15
    walls[wall.id] = wall
  })
  return walls
}

function build(c: Case, variant: Variant): { doc: HouseDoc; roof: RoofShape; supports: number[] } {
  const doc = emptyDoc()
  Object.assign(doc.walls, wallsUnder(c, variant))
  if (variant !== 'none' && c.raise !== undefined) doc.walls[`w${c.raise}`].toRoof = true
  const roof: RoofShape = {
    id: 'r',
    levelId: 'ground',
    nodes: c.nodes.map((p) => ({ ...p })),
    bulges: [...c.bulges],
    style: c.style,
    pitchDeg: c.pitchDeg,
    pitchDegB: c.pitchDegB ?? c.pitchDeg,
    ridgeAlongFirstEdge: true,
    overhangs: [...c.overhangs],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...c.patch,
  }
  if (c.beams) roof.beams = defaultBeams()
  if (c.ceiling) roof.ceiling = 'flat'
  if (c.dormer) {
    const fitted = fitDormer(roof, newDormer(doc, roof, c.dormer, 'dormer-1'))
    roof.dormers = fitted ? [fitted] : []
  }
  doc.roofs.r = roof
  return { doc, roof, supports: edgeSupports(doc, roof) }
}

/** Every number a pitched roof's builders and readers give, for one roof in one variant. */
function record(c: Case, variant: Variant): Record<string, unknown> {
  const { doc, roof, supports } = build(c, variant)
  const top = levelTop(doc, roof.levelId)
  const raised = raisedRuns(doc, roof)
  const faces = pitchedEdgeFaces(doc, roof)
  const holes = dormerFootprints(roof, faces)
  const drawn = roofGeometry(roof, top, false, supports, raised, holes, faces)
  const xs = c.nodes.map((p) => p.x)
  const zs = c.nodes.map((p) => p.z)
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  const grid: unknown[] = []
  for (let x = minX - 0.5; x <= maxX + 0.5 + 1e-9; x += 0.25)
    for (let z = minZ - 0.5; z <= maxZ + 0.5 + 1e-9; z += 0.25) {
      const s = roofSurfaceAt(doc, roof, at(x, z))
      grid.push(s ? [x, z, s.top, s.under] : null)
    }
  const midX = (minX + maxX) / 2
  const midZ = (minZ + maxZ) / 2
  const base = top + roof.baseOffset
  const fitted = roof.dormers?.length ? fittedDormers(roof, top, faces) : []
  const toRoof = Object.values(doc.walls).filter((w) => w.toRoof)
  return round({
    supports,
    raised,
    holes,
    geometry: Array.from(drawn.getAttribute('position').array),
    cutPieces: roofCutPieces(roof, drawn, top, raised, holes, faces).map((piece) => ({
      positions: Array.from(piece.solid.getAttribute('position').array),
      faceGroup: piece.faceGroup,
      hiddenGroup: piece.hiddenGroup ?? null,
    })),
    surface: grid,
    creases: [
      roofCreases(doc, roof, at(minX - 1, midZ), at(maxX + 1, midZ)),
      roofCreases(doc, roof, at(midX, minZ - 1), at(midX, maxZ + 1)),
    ],
    beams: beamsOf(doc, roof),
    dormers: fitted.map(({ dormer, shape }: { dormer: Dormer; shape: unknown }) => ({ id: dormer.id, shape, parts: dormerParts(dormer, shape as never) })),
    arrows: {
      sides: roof.nodes.map((_, i) => sideArrow(roof, i, base, supports[i], faces)),
      wedges: roof.nodes.map((_, i) => wedgeArrow(roof, i, base, supports[i], faces)),
      ridge: ridgeArrow(roof, base, faces),
      apex: apexArrow(roof, base, faces),
      radius: radiusArrow(roof, base),
      base: baseArrow(roof, base),
      thickness: thicknessArrow(roof, base),
    },
    toRoof: toRoof.map((w) => ({ wall: w.id, top: raisedTop(doc, w) })),
    ceilingRooms: flatCeilingRooms(doc, roof).map((r) => r.id),
  }) as Record<string, unknown>
}

describe('every pitched roof on 0.15 walls, as built today (R2 T0)', () => {
  it('matches the baseline snapshot', () => {
    const now: Record<string, unknown> = {}
    for (const variant of VARIANTS) for (const c of CASES) now[`${variant}/${c.name}`] = record(c, variant)
    expect(Object.keys(now)).toHaveLength(VARIANTS.length * CASES.length)
    if (GENERATE) {
      writeFileSync(DATA_PATH, `// The pitched roofs' baseline (R2 T0): generated from the code as it stood before R2 by \`UPDATE_PITCHED_BASELINE=1 npx vitest run pitchedBaseline\`.\n// Numbers are rounded to 1e-9 in the test; a normal run only compares. Do not edit by hand.\n// prettier-ignore\nexport const PITCHED_BASELINE: Record<string, unknown> = ${JSON.stringify(now)}\n`)
      return
    }
    expect(JSON.parse(JSON.stringify(now))).toEqual(PITCHED_BASELINE)
  })
})

describe('the reference houses’ pitched edges', () => {
  // Pitched builders take the constant support (reachFromOutline's default, half a 0.15 wall), not edgeSupports:
  // edgeSupports gives 0 on a bare edge, which the pitched builders never read. Pin both facts, so P1's resolver
  // has a baseline to be checked against.
  it('are each built at the 0.075 support the pitched builders use', () => {
    expect(WALL_THICKNESS / 2).toBe(0.075)
    let edges = 0
    for (const doc of Object.values(referenceHouses()))
      for (const roof of Object.values(doc.roofs)) {
        if (!isPitched(roof.style)) continue
        roof.overhangs.forEach((overhang) => {
          expect(reachFromOutline(0)).toBe(0.075)
          expect(reachFromOutline(overhang)).toBe(overhang + 0.075)
          edges++
        })
      }
    expect(edges).toBeGreaterThan(0)
  })

  it('build the same geometry whatever edgeSupports says', () => {
    for (const doc of Object.values(referenceHouses()))
      for (const roof of Object.values(doc.roofs)) {
        if (!isPitched(roof.style)) continue
        const top = levelTop(doc, roof.levelId)
        const raised = raisedRuns(doc, roof)
        const holes = dormerFootprints(roof)
        const withSupports = roofGeometry(roof, top, false, edgeSupports(doc, roof), raised, holes)
        const without = roofGeometry(roof, top, false, undefined, raised, holes)
        expect(Array.from(withSupports.getAttribute('position').array)).toEqual(Array.from(without.getAttribute('position').array))
      }
  })
})
