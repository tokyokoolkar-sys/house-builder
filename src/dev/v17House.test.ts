import { describe, expect, it } from 'vitest'
import { parseDoc } from '../core/save'
import type { HouseDoc } from '../core/types'
import { fittedDormers } from '../features/roofs/dormers'
import { referenceHouses } from './referenceHouses'

describe('the v17 reference house', () => {
  const doc = referenceHouses().v17
  const roofs = Object.values(doc.roofs)
  const walls = Object.values(doc.walls)
  const shapes = Object.values(doc.shapes)
  const mansard = roofs.find((r) => r.style === 'mansard')!
  const beamed = roofs.find((r) => r.beams)!
  const ceiled = roofs.find((r) => r.ceiling === 'flat')!

  it('comes right before v18, the last', () => {
    const keys = Object.keys(referenceHouses())
    expect(keys.at(-2)).toBe('v17')
    expect(keys.at(-1)).toBe('v18')
  })

  it('saves and loads as the same document', () => {
    expect(parseDoc(JSON.stringify(doc))).toEqual(doc)
  })

  it('has a low inner wall of 1.1 m and a low wall of 0.9 m that runs off the bottom wall', () => {
    const low = walls.filter((w) => w.low !== undefined)
    expect(low.filter((w) => w.low === 1.1).length).toBeGreaterThanOrEqual(2)
    const off = low.filter((w) => w.low === 0.9)
    expect(off).toHaveLength(1)
    expect(off[0].a.x === -5 || off[0].b.x === -5).toBe(true)
  })

  it('has a mansard with a gable and a shed dormer, and both are kept on their faces', () => {
    expect(mansard).toMatchObject({ style: 'mansard', pitchDeg: 70, pitchDegUpper: 20, breakHeight: 1.8 })
    const dormers = mansard.dormers ?? []
    expect(dormers.map((d) => d.style).sort()).toEqual(['gable', 'shed'])
    expect(fittedDormers(mansard)).toHaveLength(2)
  })

  it('has a gable dormer on house B that is kept', () => {
    expect(beamed.dormers).toHaveLength(1)
    expect(fittedDormers(beamed)).toHaveLength(1)
  })

  it('has beams on house B’s gable, and none on the open ceiling of house C', () => {
    expect(beamed).toMatchObject({ style: 'gable', beams: { spacing: 0.6, size: 0.08 } })
    expect(beamed.beams!.finish.kind).toBe('wood')
    expect(beamed.ceiling).toBeUndefined()
    expect(ceiled.beams).toBeUndefined()
  })

  it('has a flat ceiling in wood on house C’s gable', () => {
    expect(ceiled).toMatchObject({ style: 'gable', ceiling: 'flat', ceilingFinish: { kind: 'wood' } })
  })

  it('has a niche: a cut prism attached to a wall of house A', () => {
    const niche = shapes.find((s) => s.mode === 'cut')!
    expect(niche).toMatchObject({ kind: 'prism', attach: { wallId: expect.any(String) } })
    expect(doc.walls[niche.attach!.wallId]).toBeDefined()
    expect(niche.lift).toBe(0.9)
  })

  it('has a shelf: a solid prism attached to a wall of house B', () => {
    const shelf = shapes.find((s) => s.mode === 'solid')!
    expect(shelf).toMatchObject({ kind: 'prism', attach: { wallId: expect.any(String) } })
    expect(doc.walls[shelf.attach!.wallId]).toBeDefined()
  })

  it('is built the same every time', () => {
    // Walls take fresh ids from insertWalls, as in the other reference houses; the rest has the counter's ids.
    const counted = (house: HouseDoc) =>
      JSON.stringify({
        ...house,
        walls: Object.values(house.walls).map((wall) => ({ ...wall, id: '' })),
        openings: Object.values(house.openings).map((o) => ({ ...o, wallId: '' })),
        shapes: Object.values(house.shapes).map((s) => ({ ...s, attach: s.attach && { ...s.attach, wallId: '' } })),
      })
    expect(counted(referenceHouses().v17)).toBe(counted(doc))
  })
})
