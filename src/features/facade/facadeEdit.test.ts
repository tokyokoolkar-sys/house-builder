import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { facadeSidePart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import { docWith } from '../walls/testDocs'
import { FACADE_STEP, setFacadeKind, setFacadeNumber, setFacadeOverOpenings, stepFacade } from './facadeEdit'

const doc = () => useHouse.getState().doc
const wallOf = () => doc().walls.w

beforeEach(() => {
  useHouse.setState({ doc: docWith({ w: [0, 0, 4, 0] }) })
})

describe('the facade card (SPEC v16 rule 12)', () => {
  it('choosing a kind on a side with none creates it with the FACADE defaults and the default frame finish', () => {
    expect(setFacadeKind('w', 'left', 'louvreV')).toBe(true)
    const layer = wallOf().facade?.left
    expect(layer).toMatchObject({ kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15 })
    expect(layer?.finish).toEqual(DEFAULT_FINISH.frame('classic'))
    expect(wallOf().facade?.right).toBeUndefined()
  })

  it('choosing None takes the layer away, and the side with no layer leaves no empty record', () => {
    setFacadeKind('w', 'left', 'boards')
    expect(setFacadeKind('w', 'left', null)).toBe(true)
    expect(wallOf().facade).toBeUndefined()
    expect(setFacadeKind('w', 'left', null)).toBe(false)
  })

  it('a typed size beyond its limit is pulled in, and the spacing follows to stay clear of it', () => {
    setFacadeKind('w', 'left', 'louvreV')
    setFacadeNumber('w', 'left', 'size', 0.9)
    expect(wallOf().facade?.left?.size).toBe(0.3)
    setFacadeNumber('w', 'left', 'spacing', 0.01)
    expect(wallOf().facade?.left?.spacing).toBeCloseTo(0.31, 9)
  })

  it('the − / + buttons step by a centimetre', () => {
    setFacadeKind('w', 'left', 'screen')
    stepFacade('w', 'left', 'depth', 1)
    expect(wallOf().facade?.left?.depth).toBeCloseTo(0.1 + FACADE_STEP, 9)
    stepFacade('w', 'left', 'depth', -1)
    expect(wallOf().facade?.left?.depth).toBeCloseTo(0.1, 9)
  })

  it('"over openings" is offered for louvres only', () => {
    setFacadeKind('w', 'left', 'boards')
    expect(setFacadeOverOpenings('w', 'left', true)).toBe(false)
    expect(wallOf().facade?.left?.overOpenings).toBeUndefined()
    setFacadeKind('w', 'left', 'louvreH')
    expect(setFacadeOverOpenings('w', 'left', true)).toBe(true)
    expect(wallOf().facade?.left?.overOpenings).toBe(true)
  })

  it('switching from louvres to a screen drops "over openings"', () => {
    setFacadeKind('w', 'left', 'louvreV')
    setFacadeOverOpenings('w', 'left', true)
    setFacadeKind('w', 'left', 'screen')
    expect(wallOf().facade?.left?.overOpenings).toBeUndefined()
  })
})

describe('the facade finish part (SPEC v16 rule 14)', () => {
  it('writes the layer of its own side and no other', () => {
    setFacadeKind('w', 'left', 'louvreV')
    setFacadeKind('w', 'right', 'boards')
    const part = facadeSidePart('w', 'left')
    const next = DEFAULT_FINISH.frame('modern')
    const draft = structuredClone(doc())
    part.write(draft, next)
    expect(draft.walls.w.facade?.left?.finish).toEqual(next)
    expect(draft.walls.w.facade?.right?.finish).toEqual(wallOf().facade?.right?.finish)
  })

  it('has no finish to show on a side with no layer', () => {
    expect(facadeSidePart('w', 'left').read(doc())).toBeUndefined()
  })
})
