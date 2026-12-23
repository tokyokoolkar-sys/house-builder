import { describe, expect, it } from 'vitest'
import { mixSeed, textSeed } from '../../core/random'
import { grow, LEAF_SIZE, sine, type PlantForm } from './grow'
import { plantBody, type PlantMesh, type PlantWeight } from './plantBody'
import { planterBody } from './plantParts'

const FORMS: PlantForm[] = ['broad', 'spreading', 'column', 'stems', 'conifer', 'palm', 'loose', 'flowering', 'clipped', 'grass', 'hedge']
/** a size each form is placed at: width, depth, height */
const SIZES: Record<PlantForm, [number, number, number]> = {
  broad: [4, 4, 6],
  spreading: [6, 6, 4.8],
  column: [1.7, 1.7, 7],
  stems: [1.5, 1.5, 3],
  conifer: [3.2, 3.2, 7],
  palm: [4, 4, 6],
  loose: [0.8, 0.8, 0.9],
  flowering: [0.8, 0.8, 0.9],
  clipped: [0.8, 0.8, 0.8],
  grass: [0.9, 0.9, 0.9],
  hedge: [2, 0.6, 1.2],
}
const body = (form: PlantForm, seed = 7, size = SIZES[form], weight: PlantWeight = 'full') =>
  plantBody({ form, seed, width: size[0], depth: size[1], height: size[2], weight })

function bounds(mesh: PlantMesh) {
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  mesh.position.forEach((v, i) => {
    lo[i % 3] = Math.min(lo[i % 3], v)
    hi[i % 3] = Math.max(hi[i % 3], v)
  })
  return { lo, hi }
}

/** one number for all of a plant's natural shape: the same one means the same plant */
function print(form: PlantForm, seed: number): number {
  const { limbs, leaves } = grow(form, seed, { w: 2, d: 0.6, h: 1.2 })
  const words = new Uint32Array(leaves.buffer)
  let h = mixSeed(limbs.length, leaves.length)
  for (const word of words) h = mixSeed(h, word)
  for (const limb of limbs) for (const word of new Uint32Array(new Float32Array([...limb.at, ...limb.radius]).buffer)) h = mixSeed(h, word)
  return h
}

describe('growing a plant (SPEC v52 rules 1, 2)', () => {
  it.each(FORMS)('%s: the same seed grows the same plant, another seed another', (form) => {
    expect(print(form, 7)).toBe(print(form, 7))
    expect(print(form, 7)).not.toBe(print(form, 8))
  })

  // A seed is all a house file keeps of a plant: a change here changes the plants of every saved house.
  it('what each seed grows has not changed since v52', () => {
    expect(Object.fromEntries(FORMS.map((form) => [form, print(form, 20261223)]))).toMatchInlineSnapshot(`
      {
        "broad": 2917774980,
        "clipped": 3098712664,
        "column": 395092073,
        "conifer": 1085629847,
        "flowering": 2340196906,
        "grass": 3347261891,
        "hedge": 3092581534,
        "loose": 3915240356,
        "palm": 2786487899,
        "spreading": 3040432656,
        "stems": 1686506005,
      }
    `)
  })

  it('every number is finite, and there are neither too few leaves nor too many', () => {
    for (const form of FORMS) {
      for (let seed = 1; seed <= 6; seed++) {
        const { limbs, leaves } = grow(form, seed, { w: 2, d: 0.6, h: 1.2 })
        expect(leaves.every(Number.isFinite), form).toBe(true)
        expect(limbs.every((l) => l.at.length === l.radius.length * 3 && l.at.every(Number.isFinite) && l.radius.every((r) => r > 0)), form).toBe(true)
        const count = leaves.length / LEAF_SIZE
        expect(count, `${form} ${seed}`).toBeGreaterThan(300)
        expect(count, `${form} ${seed}`).toBeLessThan(16000)
      }
    }
  })

  it('its sine is the sine', () => {
    for (let a = -9; a < 9; a += 0.037) expect(sine(a)).toBeCloseTo(Math.sin(a), 6)
  })

  it('two texts have two seeds', () => {
    expect(textSeed('a')).not.toBe(textSeed('b'))
    expect(textSeed('a')).toBe(textSeed('a'))
  })
})

describe('a plant at its size (SPEC v52 rules 3-6)', () => {
  it.each(FORMS)('%s: lies in its box, reaches its top and a side each way, at every weight', (form) => {
    for (let seed = 1; seed <= 4; seed++) {
      for (const weight of ['full', 'half', 'light'] as const) {
        const [w, d, h] = SIZES[form]
        const { mesh, hull } = body(form, seed, SIZES[form], weight)
        const { lo, hi } = bounds(mesh)
        expect(Math.max(hi[0], -lo[0])).toBeCloseTo(w / 2, 4)
        expect(Math.max(hi[2], -lo[2])).toBeCloseTo(d / 2, 4)
        expect(hi[1]).toBeCloseTo(h, 4)
        expect(lo[1]).toBeGreaterThanOrEqual(0)
        expect(lo[1]).toBeLessThan(0.12)
        const around = bounds(hull)
        for (const [axis, half] of [[0, w / 2], [2, d / 2]] as const) {
          expect(around.hi[axis]).toBeLessThanOrEqual(half + 1e-5)
          expect(around.lo[axis]).toBeGreaterThanOrEqual(-half - 1e-5)
        }
        expect(around.hi[1]).toBeLessThanOrEqual(h + 1e-5)
        expect(around.hi[1]).toBeGreaterThan(h * 0.99)
      }
    }
  })

  it.each(FORMS)('%s: holds at the smallest, the flattest and the thinnest size', (form) => {
    for (const size of [[0.05, 0.05, 0.05], [6, 6, 0.05], [0.05, 0.05, 8], [6, 0.05, 3], [6, 6, 8]] as [number, number, number][]) {
      const { mesh, stems, hull } = body(form, 3, size)
      const { lo, hi } = bounds(mesh)
      expect([...lo, ...hi, ...hull.position].every(Number.isFinite)).toBe(true)
      expect(Math.max(hi[0], -lo[0]), `${size}`).toBeLessThanOrEqual(size[0] / 2 + 1e-5)
      expect(Math.max(hi[2], -lo[2]), `${size}`).toBeLessThanOrEqual(size[1] / 2 + 1e-5)
      expect(hi[1], `${size}`).toBeLessThanOrEqual(size[2] + 1e-5)
      for (const s of stems) expect([s.x0, s.x1, s.z0, s.z1].every(Number.isFinite)).toBe(true)
    }
  })

  it('a leaf keeps its shape when the plant is stretched', () => {
    // the first leaf of a broad tree, from its foot to its widest corners and its tip
    const leaf = (size: [number, number, number]) => {
      const { mesh } = body('broad', 5, size)
      const at = mesh.position.length / 3
      const p = (i: number) => mesh.position.slice((at - 6 + i) * 3, (at - 6 + i) * 3 + 3)
      const far = (a: Float32Array, b: Float32Array) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      return far(p(0), p(3)) / far(p(1), p(5))
    }
    expect(leaf([8, 8, 2])).toBeCloseTo(leaf([4.4, 4.4, 6]), 3)
    expect(leaf([1, 3, 8])).toBeCloseTo(leaf([4.4, 4.4, 6]), 3)
  })

  it('each weight draws fewer triangles than the one above it', () => {
    for (const form of FORMS) {
      const [full, half, light] = (['full', 'half', 'light'] as const).map((weight) => body(form, 2, SIZES[form], weight).mesh.index.length / 3)
      expect(half, form).toBeLessThan(full * 0.75)
      expect(light, form).toBeLessThan(half * 0.75)
      expect(full, form).toBeLessThan(75000)
    }
  })

  it('a hedge has more leaves the longer it is, not larger ones', () => {
    const short = body('hedge', 1, [1, 0.6, 1.2]).mesh.index.length
    expect(body('hedge', 1, [4, 0.6, 1.2]).mesh.index.length).toBeGreaterThan(short * 2.5)
    expect(body('hedge', 1, [6, 6, 3]).mesh.index.length / 12).toBeLessThan(16100)
  })
})

describe('the hull and the stems (SPEC v52 rules 12-14)', () => {
  it.each(FORMS)('%s: a few hundred triangles stand for the plant', (form) => {
    expect(body(form).hull.index.length / 3).toBeLessThan(700)
  })

  it('a tree is stopped at by its trunk, near its centre and far thinner than its crown', () => {
    for (const form of ['broad', 'spreading', 'column', 'conifer', 'palm'] as const) {
      const { stems } = body(form)
      expect(stems).toHaveLength(1)
      const [{ x0, x1, z0, z1 }] = stems
      expect(x0).toBeLessThan(0)
      expect(x1).toBeGreaterThan(0)
      expect(Math.max(x1 - x0, z1 - z0), form).toBeLessThan(1)
      expect(Math.min(x1 - x0, z1 - z0), form).toBeGreaterThan(0.08)
    }
    expect(body('stems', 7, [3.4, 3.4, 6.6]).stems).toHaveLength(3)
  })
})

describe('a planter (SPEC v52 rules 2, 3)', () => {
  const planter = (form: PlantForm, [width, depth, height]: number[], seed = 7) => planterBody({ form, seed, width, depth, height, weight: 'full' })

  it.each(['loose', 'flowering', 'clipped', 'grass'] as const)('%s: the box and its plants lie within its size, whichever way it is long', (form) => {
    for (const size of [[0.8, 0.4, 0.5], [0.4, 3, 0.6], [6, 0.3, 0.4], [0.05, 0.05, 0.05], [2, 2, 2]]) {
      const { mesh, hull, stems } = planter(form, size)
      for (const { lo, hi } of [bounds(mesh), bounds(hull)]) {
        expect(Math.max(hi[0], -lo[0])).toBeCloseTo(size[0] / 2, 4)
        expect(Math.max(hi[2], -lo[2])).toBeCloseTo(size[1] / 2, 4)
        expect(lo[1]).toBeCloseTo(0, 6)
        expect(hi[1]).toBeLessThanOrEqual(size[2] + 1e-5)
      }
      expect(bounds(mesh).hi[1]).toBeCloseTo(size[2], 4)
      expect(stems).toEqual([])
      expect(mesh.index.reduce((most, i) => Math.max(most, i), 0)).toBeLessThan(mesh.position.length / 3)
    }
  })

  it('a long one holds more plants than a short one, never more than six, and no two alike', () => {
    const triangles = (length: number) => planter('grass', [length, 0.4, 0.6]).mesh.index.length
    expect(triangles(1.6)).toBeGreaterThan(triangles(0.4))
    expect(triangles(6)).toBe(triangles(5.5))
    expect(planter('grass', [1.6, 0.4, 0.6], 8).mesh.position).not.toEqual(planter('grass', [1.6, 0.4, 0.6]).mesh.position)
  })
})
