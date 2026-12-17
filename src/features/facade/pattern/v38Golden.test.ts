// v38 (SPEC v38 rule 4): what must not move. Taken from main f774d35 before any v38 change: every straight wall side's
// pattern copies and their world matrices (three reference houses, several presets and one cut variant), square-cornered
// screens' copies and world matrices, and the older kinds' members and walker boxes on a curved wall. Each face is kept
// as its counts and, per matrix element, the sum and the sum of squares over its copies (so the order of copies does not
// matter), and per frequency the sum of sin and cos of a weighted sum of each matrix's elements (so one copy moved by a
// tenth of a millimetre, or two copies swapping their turns, shows); compared to 1e-6 (the waves to 1e-5, absolute).
// GOLDEN_WRITE=1 writes the file instead, only ever from the code the file pins: commit 8b3133e (v36's drawing, with
// screenDraws pulled out unchanged), after the v38 Part A review.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { Matrix4 } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { bottomOf } from '../../../core/levels'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, FacadePattern, HouseDoc, Railing, Side, Wall } from '../../../core/types'
import { referenceHouses } from '../../../dev/referenceHouses'
import { screenDraws } from '../../railings/screen/screenDraw'
import { arcOf } from '../../walls/arc'
import { addOpening, docWith } from '../../walls/testDocs'
import { presetNamed } from '../card/presets'
import { facadeMembers, facadeWalkerBoxes, patternFaceOf } from '../facadeGeometry'
import { partMatrix } from './partGeometry'
import { batchesOf, drawnCopies, instanceMatrix, wallFaceMatrix } from './patternDraw'
import { copyMatrix } from './partGeometry'
import { cutPlan } from './cutCopies'
import { placeCopies, type Copy } from './placeCopies'

const FILE = new URL('./__golden__/v38.json', import.meta.url)
const WRITE = process.env.GOLDEN_WRITE === '1'

/** One face's digest: counts, and per matrix element the sum and sum of squares over its instances. */
interface Digest {
  whole: number
  cut: number
  sums: number[]
  squares: number[]
  /** per frequency in WAVES: Σ sin(f·h), Σ cos(f·h) over the matrices, h a weighted sum of each one's elements */
  waves: number[]
}

/** Fixed weights for the elements, none alike, so no two elements trade places unseen. */
const WEIGHTS = Array.from({ length: 16 }, (_, k) => 0.3 + ((k * 0.6180339887) % 1) * 0.7)
const WAVES = [97, 991]

function digest(matrices: Matrix4[], whole: number, cut: number): Digest {
  const sums = new Array<number>(16).fill(0)
  const squares = new Array<number>(16).fill(0)
  const waves = new Array<number>(WAVES.length * 2).fill(0)
  for (const m of matrices) {
    let h = 0
    m.elements.forEach((e, k) => {
      sums[k] += e
      squares[k] += e * e
      h += e * WEIGHTS[k]
    })
    WAVES.forEach((f, i) => {
      waves[2 * i] += Math.sin(f * h)
      waves[2 * i + 1] += Math.cos(f * h)
    })
  }
  return { whole, cut, sums, squares, waves }
}

/** The world matrices of a face's whole copies (per part) and cut copies' placements, under `place` (face → world). */
function faceMatrices(pattern: FacadePattern, copies: readonly Copy[], cut: readonly Copy[], gap: number, place: (copy: Copy) => Matrix4): Matrix4[] {
  const out: Matrix4[] = []
  for (const batch of batchesOf(pattern.cell, copies)) {
    for (const copy of batch.copies) out.push(place(copy).multiply(instanceMatrix(copy, batch.part, gap)))
  }
  for (const part of pattern.cell.parts) {
    for (const copy of cut) out.push(place(copy).multiply(copyMatrix(copy, gap)).multiply(partMatrix(part)))
  }
  return out
}

const pattern = (name: string): Facade => {
  const preset = presetNamed(name)
  if (!preset || !('make' in preset)) throw new Error(name)
  return facadeLimits(preset.make())
}

/** A Wave cut at openings, in a band, with a point-driven turn: the cut and band paths. */
function cutVariant(): Facade {
  const wave = pattern('Wave')
  const p = wave.pattern!
  return {
    ...wave,
    pattern: {
      ...p,
      atOpenings: 'cut',
      band: { x0: 0.4, x1: 3.1, y0: 0.3, y1: 2.2 },
      rules: [...p.rules, { property: 'turn', driver: { kind: 'point', x: 1.5, y: 1.2, radius: 2 }, min: 0, max: 30, ease: 'inOut' }],
    },
  }
}

const LAYERS: [string, () => Facade][] = [
  ['Sawtooth', () => pattern('Sawtooth')],
  ['Wave', () => pattern('Wave')],
  ['Fins', () => pattern('Fins')],
  ['Glass blocks', () => pattern('Glass blocks')],
  ['Perforated', () => pattern('Perforated')],
  ['Terracotta rods', () => pattern('Terracotta rods')],
  ['Wave cut', cutVariant],
]

/** Every straight wall side of the house, each layer in turn: its digest by `house:wall:side:layer`. */
function wallFaces(name: string, doc: HouseDoc, out: Record<string, Digest>): void {
  // Wall ids are made afresh each build, so a face is named by where its wall stands.
  const seen = new Map<string, number>()
  for (const wall of Object.values(doc.walls)) {
    if (arcOf(wall)) continue
    const at = [wall.a.x, wall.a.z, wall.b.x, wall.b.z, bottomOf(wall)].map((n) => n.toFixed(3)).join(',')
    const n = (seen.get(at) ?? 0) + 1
    seen.set(at, n)
    const where = n > 1 ? `${at}#${n}` : at
    for (const side of ['left', 'right'] as Side[]) {
      for (const [label, make] of LAYERS) {
        const facade = make()
        const p = facade.pattern!
        const face = patternFaceOf(doc, wall, side, facade.gap)
        if (face.height <= 0) continue
        const copies = drawnCopies(p, face, placeCopies(p, face))
        const { cut } = cutPlan(copies)
        const frame = wallFaceMatrix(wall, side)
        out[`${name}:${where}:${side}:${label}`] = digest(
          faceMatrices(p, copies, cut, facade.gap, () => frame.clone()),
          copies.filter((c) => !c.clipped).length,
          cut.length,
        )
      }
    }
  }
}

const finish = DEFAULT_FINISH.frame('classic')

function screen(id: string, nodes: Railing['nodes'], layer: Facade): Railing {
  return { id, levelId: 'L', nodes, kind: 'screen', height: 2.4, finish, facade: layer }
}

/** Square-cornered (and 45°) screens: every bend over 10°, so v38 must draw them as v36 did. */
const SCREENS: [string, Railing['nodes']][] = [
  ['L', [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }]],
  ['U', [{ x: 0, z: 2 }, { x: 0, z: 0 }, { x: 2.5, z: 0 }, { x: 2.5, z: 2 }]],
  ['zig', [{ x: 0, z: 0 }, { x: 1.5, z: 0 }, { x: 2.56, z: 1.06 }, { x: 4, z: 1.06 }]],
  ['straight', [{ x: 1, z: 1 }, { x: 4.2, z: 2.1 }]],
]

function screenFaces(out: Record<string, Digest>): void {
  for (const [shape, nodes] of SCREENS) {
    for (const label of ['Slats', 'Wave', 'Glass blocks', 'Fins']) {
      const railing = screen(shape, nodes, pattern(label))
      let whole = 0
      let cut = 0
      const matrices: Matrix4[] = []
      for (const draw of screenDraws(railing, 0)) {
        whole += draw.drawn.copies.filter((c) => !c.clipped).length
        cut += draw.drawn.cut.length
        matrices.push(...faceMatrices(draw.pattern, draw.drawn.copies, draw.drawn.cut, 0, (copy) => draw.place(copy)))
      }
      out[`screen:${shape}:${label}`] = digest(matrices, whole, cut)
    }
  }
}

/** The older kinds on a curved wall, both sides, with a door: their members' corners and heights and walker boxes. */
function oldKindsOnCurve(out: Record<string, number[]>): void {
  const kinds: Facade[] = [
    { kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish },
    { kind: 'louvreH', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.2, finish },
    { kind: 'boards', gap: 0.03, depth: 0.02, size: 0.12, spacing: 0.14, finish },
    { kind: 'screen', gap: 0.08, depth: 0.04, size: 0.02, spacing: 0.1, finish },
  ]
  for (const bulge of [1.2, -0.8]) {
    for (const side of ['left', 'right'] as Side[]) {
      for (const facade of kinds) {
        const doc = docWith({ w: [0, 0, 5, 0] })
        doc.walls.w.bulge = bulge
        addOpening(doc, 'd', 'w', 2.4)
        doc.walls.w.facade = { [side]: facade }
        const wall: Wall = doc.walls.w
        const numbers = [
          ...facadeMembers(doc, wall, side).flatMap((m) => [...m.corners.flatMap((c) => [c.x, c.z]), m.y0, m.y1]),
          ...facadeWalkerBoxes(doc, wall, side).flatMap((b) => [...b.corners.flatMap((c) => [c.x, c.z]), b.y0, b.y1]),
        ]
        out[`curve:${bulge}:${side}:${facade.kind}`] = [numbers.length, numbers.reduce((s, n) => s + n, 0), numbers.reduce((s, n) => s + n * n, 0)]
      }
    }
  }
}

interface Golden {
  walls: Record<string, Digest>
  screens: Record<string, Digest>
  oldOnCurve: Record<string, number[]>
}

function current(): Golden {
  const houses = referenceHouses()
  const walls: Record<string, Digest> = {}
  for (const name of ['cottage', 'turned', 'v16']) wallFaces(name, houses[name], walls)
  const screens: Record<string, Digest> = {}
  screenFaces(screens)
  const oldOnCurve: Record<string, number[]> = {}
  oldKindsOnCurve(oldOnCurve)
  return { walls, screens, oldOnCurve }
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))

function expectDigest(key: string, got: Digest, want: Digest | undefined) {
  expect(want, key).toBeDefined()
  expect([got.whole, got.cut], key).toEqual([want!.whole, want!.cut])
  got.sums.forEach((s, k) => expect(close(s, want!.sums[k]), `${key} sum ${k}: ${s} vs ${want!.sums[k]}`).toBe(true))
  got.squares.forEach((s, k) => expect(close(s, want!.squares[k]), `${key} square ${k}`).toBe(true))
  got.waves.forEach((w, k) => expect(Math.abs(w - want!.waves[k]), `${key} wave ${k}: ${w} vs ${want!.waves[k]}`).toBeLessThan(1e-5))
}

describe('v38 golden: what v36 drew stays put (SPEC v38 rule 4)', () => {
  const now = current()
  if (WRITE) {
    writeFileSync(FILE, JSON.stringify(now))
    it('wrote the golden', () => expect(existsSync(FILE)).toBe(true))
    return
  }
  const golden = JSON.parse(readFileSync(FILE, 'utf8')) as Golden

  it('covers enough faces to mean something', () => {
    expect(Object.keys(golden.walls).length).toBeGreaterThan(200)
    expect(Object.keys(golden.screens)).toHaveLength(16)
    expect(Object.keys(golden.oldOnCurve)).toHaveLength(16)
    expect(Object.values(golden.walls).reduce((n, d) => n + d.whole, 0)).toBeGreaterThan(20000)
    expect(Object.values(golden.walls).reduce((n, d) => n + d.cut, 0)).toBeGreaterThan(500)
  })

  it('straight walls: the same copies, cut copies and world matrices', () => {
    expect(Object.keys(now.walls).sort()).toEqual(Object.keys(golden.walls).sort())
    for (const [key, got] of Object.entries(now.walls)) expectDigest(key, got, golden.walls[key])
  })

  it('square-cornered screens: the same copies, cut copies and world matrices', () => {
    expect(Object.keys(now.screens).sort()).toEqual(Object.keys(golden.screens).sort())
    for (const [key, got] of Object.entries(now.screens)) expectDigest(key, got, golden.screens[key])
  })

  it('the older kinds on a curved wall: the same members and walker boxes', () => {
    for (const [key, got] of Object.entries(now.oldOnCurve)) {
      const want = golden.oldOnCurve[key]
      expect(got[0], key).toBe(want[0])
      expect(close(got[1], want[1]) && close(got[2], want[2]), key).toBe(true)
    }
  })
})
