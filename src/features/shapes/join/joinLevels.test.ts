// A join is its id on one level (SPEC v16 rule 17). The same id on two levels is two joins: the load gives the upper
// level's copy a fresh id, and every helper (unions, selection, Break apart) groups by level and id.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import { parseDoc } from '../../../core/save'
import { useHouse } from '../../../core/store'
import type { FreeShape, HouseDoc } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { newShape } from '../shapeRules'
import { breakApart } from './joinActions'
import { breakableJoin, expandJoins, joinKey, unionGroups } from './joins'

/** Two shapes on the ground and two on the level above, all with the join id "j" (a 2 + 2 file). */
function twoLevels(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 } as HouseDoc['levels'][number])
  const s = (id: string, levelId: string, x: number): FreeShape => ({ ...newShape(id, levelId, 'box', 'solid', { x, z: 0 }), join: 'j' })
  doc.shapes = { a: s('a', 'ground', 0), b: s('b', 'ground', 0.5), c: s('c', 'up', 0), d: s('d', 'up', 0.5) }
  return doc
}

beforeEach(() => {
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [], selection: null, selected: [] })
})

describe('a join held by 2 + 2 shapes on two levels', () => {
  it('loads as two joins: the ground keeps the id, the upper level gets a fresh one', () => {
    const read = parseDoc(JSON.stringify(twoLevels()))
    if (read instanceof Error) throw read
    expect(read.shapes.a.join).toBe('j')
    expect(read.shapes.b.join).toBe('j')
    expect(read.shapes.c.join).toBeDefined()
    expect(read.shapes.c.join).not.toBe('j')
    expect(read.shapes.d.join).toBe(read.shapes.c.join)
  })

  it('draws as two unions, each on one level, and a click on the ground selects only the ground pair', () => {
    const read = parseDoc(JSON.stringify(twoLevels()))
    if (read instanceof Error) throw read
    const groups = [...unionGroups(read.shapes).values()]
    expect(groups).toHaveLength(2)
    for (const members of groups) expect(new Set(members.map((m) => m.levelId)).size).toBe(1)
    expect(expandJoins({ ...read, shapes: read.shapes }, [{ kind: 'shape', id: 'a' }]).map((one) => one.id).sort()).toEqual(['a', 'b'])
  })

  it('names each join by its level, so Break apart on the upper pair leaves the ground pair joined', () => {
    const read = parseDoc(JSON.stringify(twoLevels()))
    if (read instanceof Error) throw read
    expect(breakableJoin(read, [{ kind: 'shape', id: 'a' }, { kind: 'shape', id: 'b' }])).toBe(joinKey('ground', 'j'))
    useHouse.getState().load(read)
    useUI.getState().setSelected([{ kind: 'shape', id: 'c' }, { kind: 'shape', id: 'd' }])
    expect(breakApart()).toBe(true)
    const s = useHouse.getState().doc.shapes
    expect(s.c.join).toBeUndefined()
    expect(s.d.join).toBeUndefined()
    expect(s.a.join).toBe('j')
    expect(s.b.join).toBe('j')
  })
})
