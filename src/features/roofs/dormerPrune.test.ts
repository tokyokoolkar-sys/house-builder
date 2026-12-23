// v26 (roofs), no fix: what the next roof edit does to a dormer that a wall change has hidden (SPEC R2 rule P8: a wall
// edit never deletes a dormer; a dormer that no longer fits behaves as an unfit one does). This pins today's behaviour.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Dormer, HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { setWallThickness } from '../walls/thickness'
import { newDormer } from './dormerEdit'
import { fittedDormers } from './dormers'
import type { EdgeFace } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { commitRoof } from './edit'

const at = (x: number, z: number): Vec2 => ({ x, z })
const RECT = [at(0, 0), at(6, 0), at(6, 4), at(0, 4)]

const roof: RoofShape = {
  id: 'r',
  levelId: 'ground',
  nodes: RECT,
  bulges: RECT.map(() => 0),
  style: 'gable',
  pitchDeg: 45,
  pitchDegB: 45,
  ridgeAlongFirstEdge: true,
  overhangs: [0, 0, 0, 0],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
}

/** Plain walls under the two eaves only (edges 0 and 2): a thickness edit grows a wall both ways, moving its outer face. */
function house(): HouseDoc {
  const doc = emptyDoc()
  for (const i of [0, 2]) {
    doc.walls['w' + i] = {
      id: 'w' + i,
      levelId: 'ground',
      a: { ...RECT[i] },
      b: { ...RECT[(i + 1) % 4] },
      bulge: 0,
      finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
    } as Wall
  }
  doc.roofs.r = roof
  return doc
}

const fits = (r: RoofShape, dormer: Dormer, faces?: readonly EdgeFace[]) => fittedDormers({ ...r, dormers: [dormer] }, 3, faces).length === 1

describe('a dormer hidden by a wall change, then a roof edit (v26, R2)', () => {
  beforeEach(() => useUI.setState({ toasts: [] }))

  // A dormer on slope A whose back just reaches the ridge: on plain walls it fits; w0 at 0.30 moves the ridge 0.0375
  // toward it and it stops drawing.
  const start = house()
  const thick = structuredClone(start)
  thick.walls.w0.thickness = 0.3
  let spot: Vec2 | null = null
  for (let k = 0; k <= 200 && !spot; k++) {
    const p = at(3, 2 - k * 0.01)
    const d = newDormer(start, roof, p, 'd')
    if (fits(roof, d, pitchedEdgeFaces(start, roof)) && !fits(roof, d, pitchedEdgeFaces(thick, roof))) spot = p
  }

  it("the next roof edit, even a finish, prunes it from the save", () => {
    expect(spot).not.toBeNull()
    const dormer = newDormer(start, roof, spot!, 'd')
    const doc = structuredClone(start)
    doc.roofs.r = { ...roof, dormers: [dormer] }
    useHouse.getState().load(doc)

    // The wall change keeps it in the save, though it no longer draws.
    expect(setWallThickness('w0', 0.3)).toBe(true)
    const hidden = useHouse.getState().doc
    expect(hidden.roofs.r.dormers).toEqual([dormer])
    expect(fittedDormers(hidden.roofs.r, 3, pitchedEdgeFaces(hidden, hidden.roofs.r))).toHaveLength(0)

    // The next roof edit, one that moves nothing (a finish).
    const before = hidden.roofs.r
    commitRoof('Change roof finish', before, { ...before, slopes: { kind: 'shingle', color: 'slate' } })
    const after = useHouse.getState().doc.roofs.r
    expect(after.slopes.color).toBe('slate')
    // Today: the edit prunes it, in its own undo step, with the unfit dormer's toast. Putting the wall back does not
    // bring it back; undoing the roof edit does.
    expect(after).not.toHaveProperty('dormers')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Removed 1 dormer that no longer fits'])
    expect(useHouse.getState().past).toHaveLength(2)
    expect(setWallThickness('w0', 0.15)).toBe(true)
    expect(useHouse.getState().doc.roofs.r).not.toHaveProperty('dormers')
    useHouse.getState().undo()
    useHouse.getState().undo()
    expect(useHouse.getState().doc.roofs.r.dormers).toEqual([dormer])
    expect(useHouse.getState().doc.roofs.r.slopes.color).toBe('sage')
  })
})
