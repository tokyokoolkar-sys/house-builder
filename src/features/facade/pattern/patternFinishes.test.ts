import { NoColorSpace, SRGBColorSpace } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { textureMean } from '../../../scene/gi/albedo'
import { DRAWN_KINDS, finishMap, finishMean, finishNormal, finishPixels, finishTile, type DrawnKind } from './patternFinishes'

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** A finish's grey (0..1) at pixel (i, j), wrapping; and some measures of it. */
function look(kind: DrawnKind) {
  const { data, width: w, height: h } = finishPixels(kind)
  const g = (i: number, j: number) => data[(((j % h) + h) % h) * w * 4 + (((i % w) + w) % w) * 4] / 255
  let [sum, squares, along, across] = [0, 0, 0, 0]
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const p = g(i, j)
      sum += p
      squares += p * p
      along += Math.abs(g(i + 1, j) - p)
      across += Math.abs(g(i, j + 1) - p)
    }
  }
  const n = w * h
  const mean = sum / n
  const share = (test: (p: number) => boolean) => {
    let count = 0
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (test(g(i, j))) count++
    return count / n
  }
  const rows = Array.from({ length: h }, (_, j) => Array.from({ length: w }, (_, i) => g(i, j)).reduce((a, b) => a + b) / w)
  return { w, h, g, data, mean, std: Math.sqrt(squares / n - mean * mean), along: along / n, across: across / n, share, rows }
}

const std = (values: number[]) => {
  const mean = values.reduce((a, b) => a + b) / values.length
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)
}

describe('the drawn facade finishes (SPEC v36 rule 15)', () => {
  it('are drawn at once on first use, as sRGB maps repeating once per their tile in metres, the same object after', () => {
    const tiles = Object.fromEntries(DRAWN_KINDS.map((kind) => [kind, finishTile(kind)]))
    expect(tiles).toEqual({ terracotta: [0.4, 0.4], corten: [2, 2], aluminium: [0.5, 0.5], timber: [2.4, 0.6], grc: [1, 1] })
    for (const kind of DRAWN_KINDS) {
      const map = finishMap(kind)
      const [u, v] = finishTile(kind)
      expect(map.image.data, kind).toBeInstanceOf(Uint8Array)
      expect(map.colorSpace).toBe(SRGBColorSpace)
      expect([map.repeat.x, map.repeat.y]).toEqual([1 / u, 1 / v])
      expect(map.generateMipmaps).toBe(true)
      expect(finishMap(kind)).toBe(map)
    }
  })

  it('are grey (each channel alike, opaque), so the part’s colour tints them', () => {
    for (const kind of DRAWN_KINDS) {
      const { data } = finishPixels(kind)
      let grey = true
      for (let k = 0; k < data.length; k += 4) grey &&= data[k] === data[k + 1] && data[k] === data[k + 2] && data[k + 3] === 255
      expect(grey, kind).toBe(true)
    }
  })

  it('carry their exact linear mean, near white, which bounced light reads the first time without a read-back', () => {
    for (const kind of DRAWN_KINDS) {
      const { data } = finishPixels(kind)
      let sum = 0
      for (let k = 0; k < data.length; k += 4) sum += srgbToLinear(data[k] / 255)
      const exact = sum / (data.length / 4)
      const map = finishMap(kind)
      const carried = map.userData.meanLinear as number[]
      expect(carried, kind).toHaveLength(3)
      for (const value of carried) {
        expect(Number.isFinite(value)).toBe(true)
        expect(value).toBeCloseTo(exact, 9)
        expect(value).toBeGreaterThan(0.7)
        expect(value).toBeLessThan(1)
      }
      expect(finishMean(kind)).toBeCloseTo(exact, 9)
      expect(textureMean(map)).toEqual(carried)
    }
  })

  it('wrap without a seam: across the tile’s edge they step no more than anywhere inside', () => {
    for (const kind of DRAWN_KINDS) {
      const { w, h, g } = look(kind)
      const stepAt = (n: number, step: (k: number) => number) => Array.from({ length: n }, (_, k) => step(k)).reduce((a, b) => a + b) / n
      const columns = Array.from({ length: w - 1 }, (_, i) => stepAt(h, (j) => Math.abs(g(i + 1, j) - g(i, j))))
      const rows = Array.from({ length: h - 1 }, (_, j) => stepAt(w, (i) => Math.abs(g(i, j + 1) - g(i, j))))
      expect(stepAt(h, (j) => Math.abs(g(0, j) - g(w - 1, j))), kind).toBeLessThanOrEqual(Math.max(...columns) * 1.05)
      expect(stepAt(w, (i) => Math.abs(g(i, 0) - g(i, h - 1))), kind).toBeLessThanOrEqual(Math.max(...rows) * 1.05)
    }
  })

  it('terracotta: horizontal grooves every 25 mm, each its own tone', () => {
    const { along, across, rows, h } = look('terracotta')
    expect(along).toBeLessThan(across / 3)
    const pitch = Math.round((0.025 / finishTile('terracotta')[1]) * h)
    expect(pitch).toBe(16)
    const apart = (d: number) => rows.reduce((sum, r, j) => sum + Math.abs(r - rows[(j + d) % h]), 0) / h
    expect(apart(pitch)).toBeLessThan(apart(pitch / 2) / 2)
    // Each groove's middle row: their tones differ.
    expect(std(Array.from({ length: h / pitch }, (_, k) => rows[k * pitch + pitch / 2]))).toBeGreaterThan(0.01)
  })

  it('corten: mottled the same every way, blotches over a hand’s width and a fine speckle', () => {
    const { along, across, g, w } = look('corten')
    expect(along / across).toBeGreaterThan(0.8)
    expect(along / across).toBeLessThan(1.25)
    // 32 px is 12.5 cm: blotches show between such blocks.
    const blocks: number[] = []
    for (let bj = 0; bj < w / 32; bj++) {
      for (let bi = 0; bi < w / 32; bi++) {
        let sum = 0
        for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) sum += g(bi * 32 + i, bj * 32 + j)
        blocks.push(sum / 1024)
      }
    }
    expect(std(blocks)).toBeGreaterThan(0.015)
    expect(along).toBeGreaterThan(0.01)
  })

  it('aluminium: fine streaks along x, low contrast', () => {
    const { along, across, std: spread } = look('aluminium')
    expect(along).toBeLessThan(across / 4)
    expect(spread).toBeGreaterThan(0.005)
    expect(spread).toBeLessThan(0.03)
  })

  it('timber: grain along u, boards of their own tones, and knots here and there', () => {
    const { along, across, rows, h, share } = look('timber')
    expect(along).toBeLessThan(across / 3)
    // Four boards of 0.15 m, 64 px each: their tones differ.
    const board = h / 4
    expect(board).toBe(64)
    expect(std(Array.from({ length: 4 }, (_, b) => rows.slice(b * board + 2, (b + 1) * board - 2).reduce((x, y) => x + y) / (board - 4)))).toBeGreaterThan(0.01)
    const knots = share((p) => p < 0.7)
    expect(knots).toBeGreaterThan(0)
    expect(knots).toBeLessThan(0.01)
  })

  it('GRC: smooth, with sparse small pores', () => {
    const { std: spread, share, along, across } = look('grc')
    expect(spread).toBeLessThan(0.03)
    const pores = share((p) => p < 0.8)
    expect(pores).toBeGreaterThan(0.0005)
    expect(pores).toBeLessThan(0.01)
    expect(along / across).toBeGreaterThan(0.8)
    expect(along / across).toBeLessThan(1.25)
  })

  it('New’s normal maps lean the surface by its grey, facing out on average, repeating as the colour maps do', () => {
    for (const kind of DRAWN_KINDS) {
      const normal = finishNormal(kind)
      const map = finishMap(kind)
      expect(normal.colorSpace).toBe(NoColorSpace)
      expect(normal.repeat.toArray()).toEqual(map.repeat.toArray())
      expect([normal.image.width, normal.image.height]).toEqual([map.image.width, map.image.height])
      const data = normal.image.data as Uint8Array
      let [x, y, z] = [0, 0, 0]
      for (let k = 0; k < data.length; k += 4) [x, y, z] = [x + data[k] / 127.5 - 1, y + data[k + 1] / 127.5 - 1, z + data[k + 2] / 127.5 - 1]
      const n = data.length / 4
      expect(Math.abs(x / n), kind).toBeLessThan(0.01)
      expect(Math.abs(y / n), kind).toBeLessThan(0.01)
      expect(z / n, kind).toBeGreaterThan(0.95)
      expect(finishNormal(kind)).toBe(normal)
    }
  })
})

// v55 (SPEC v55 rule 39)
describe('a finish drawn ahead, some rows at a time', () => {
  const anew = async () => (vi.resetModules(), import('./patternFinishes'))
  const bytes = (map: { image: { data: ArrayBufferView | null } }) => Buffer.from((map.image.data as Uint8Array).buffer)

  it.each(['timber', 'terracotta'] as const)('%s is the one that is drawn at once, its normal map too, whether it was done or only begun', async (kind) => {
    const whole = { map: bytes(finishMap(kind)), normal: bytes(finishNormal(kind)), mean: finishMean(kind) }
    const same = (its: Awaited<ReturnType<typeof anew>>) => {
      expect(bytes(its.finishMap(kind)).equals(whole.map)).toBe(true)
      expect(bytes(its.finishNormal(kind)).equals(whole.normal)).toBe(true)
      expect(its.finishMean(kind)).toBe(whole.mean)
    }
    const done = await anew()
    await new Promise<void>((resolve) => void done.finishesAhead([kind], true, resolve))
    same(done)
    // Stopped after so many goes, of one row each by this clock: in the picture, and for the slats in their normal map.
    for (const goes of kind === 'timber' ? [1, 300] : [1]) {
      const begun = await anew()
      let now = 0
      const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 5))
      let go = () => {}
      vi.stubGlobal('requestIdleCallback', (work: () => void) => void (go = work))
      vi.stubGlobal('cancelIdleCallback', () => (go = () => {}))
      const finished = vi.fn()
      const stop = begun.finishesAhead([kind], true, finished)
      for (let i = 0; i < goes; i++) go()
      stop()
      go()
      expect(clock).toHaveBeenCalledTimes(3 * goes)
      expect(finished).not.toHaveBeenCalled()
      clock.mockRestore()
      vi.unstubAllGlobals()
      same(begun)
    }
  })

  it('is begun anew after an error halfway, which the next to wear it does not get', async () => {
    const { finishPixels: drawn } = await anew()
    const imul = Math.imul
    let calls = 0
    const once = vi.spyOn(Math, 'imul').mockImplementation((a, b) => {
      if (++calls === 50_000) throw new Error('once')
      return imul(a, b)
    })
    expect(() => drawn('corten')).toThrow('once')
    once.mockRestore()
    expect(Buffer.from(drawn('corten').data).equals(Buffer.from(finishPixels('corten').data))).toBe(true)
  })
})
