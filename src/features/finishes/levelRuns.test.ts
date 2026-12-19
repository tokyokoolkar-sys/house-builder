import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc } from '../../core/types'
import { wall } from '../walls/testDocs'

// The hooks read the doc through useView and keep their result in useMemo: here, the doc set below, worked out each call.
let current: HouseDoc
vi.mock('../../core/view', () => ({ useView: <T,>(select: (view: HouseDoc) => T) => select(current) }))
vi.mock('react', () => ({ useMemo: <T,>(make: () => T) => make() }))

// Called as plain functions here (the hooks they use are mocked above).
const { useLevelRuns: levelRunsRead, useWallRuns: wallRunsRead } = await import('./levelRuns')

afterEach(() => vi.restoreAllMocks())

describe('level runs kept for the hooks (v43 review)', () => {
  it('keeps a level’s runs that are still read while another level is edited many times', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const make = (shift: number) => {
      const doc = emptyDoc()
      doc.levels.push({ id: 'up', height: 3 })
      doc.walls.g = wall('g', [0, 0, 5, 0])
      doc.walls.u = { ...wall('u', [0, 2 + 0.001 * shift, 5, 2 + 0.001 * shift]), levelId: 'up' }
      return doc
    }
    current = make(0)
    const first = levelRunsRead('up').runs.length
    expect(first).toBeGreaterThan(1)
    const short: number[] = []
    for (let i = 1; i <= 1200; i++) {
      current = make(i)
      if (levelRunsRead('up').runs.length < first) short.push(i)
    }
    expect(short).toEqual([])
    expect(wallRunsRead({ id: 'g', levelId: 'ground' }).runs.length).toBe(1)
    expect(errors).not.toHaveBeenCalled()
  })

  it('gives a wall a new key when a wall in line with it goes, its ends where they were', () => {
    const doc = emptyDoc()
    doc.walls.a = wall('a', [0, 0, 4, 0])
    doc.walls.b = wall('b', [4, 0, 8, 0])
    current = doc
    const before = wallRunsRead({ id: 'a', levelId: 'ground' }).key
    const alone = structuredClone(doc)
    delete alone.walls.b
    current = alone
    expect(wallRunsRead({ id: 'a', levelId: 'ground' }).key).not.toBe(before)
  })
})
