// v36 (SPEC v36 rule 14, decision 8): the brush on a screen railing paints its pattern's parts all at once, as it
// does a wall's pattern layer: each part keeps its kind, one undo step; picked up, it gives its colour only. A railing
// of another kind is still not painted.
import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Railing } from '../../core/types'
import { screenFacade } from '../railings/screen/screenFace'
import { paintStroke, partLabel, targetAt, type Brush } from './brush'
import { useBrush } from './brushStore'
import { pickUp } from './stroke'

const brush: Brush = { family: 'wall', kind: 'plaster', color: 'ink', colourOnly: false }

/** A screen whose cell is a timber slat and a brick, and a bars railing. */
function house(): HouseDoc {
  const facade = screenFacade()
  facade.pattern!.cell.parts.push({ ...facade.pattern!.cell.parts[0], x: 0.01, material: { kind: 'brick', color: '#b5603c' } })
  const screen: Railing = { id: 's', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }], kind: 'screen', height: 2.4, finish: DEFAULT_FINISH.steel(), facade }
  return { ...emptyDoc(), railings: { s: screen, b: { ...screen, id: 'b', kind: 'bars', height: 1 } } }
}
const at = { x: 1, z: 0 }

beforeEach(() => useHouse.getState().load(house()))

describe('the brush on a screen (decision 8)', () => {
  it('paints every part’s colour at once, each keeping its kind, in one undo step', () => {
    const doc = useHouse.getState().doc
    const target = targetAt(doc, { selection: { kind: 'railing', id: 's' } }, 'body', at)!
    expect(partLabel(doc, target)).toBe('Screen')
    const steps = useHouse.getState().past.length
    paintStroke([target], brush)
    const after = useHouse.getState()
    expect(after.past.length).toBe(steps + 1)
    expect(after.doc.railings.s.facade!.pattern!.cell.parts.map((p) => p.material)).toEqual([
      { kind: 'timber', color: 'ink' },
      { kind: 'brick', color: 'ink' },
    ])
  })

  it('picked up, gives its first part’s colour and keeps the brush’s kind', () => {
    useBrush.setState({ family: 'wall', kind: 'brick', color: 'sage', colourOnly: false, stroke: [] })
    pickUp(targetAt(useHouse.getState().doc, { selection: { kind: 'railing', id: 's' } }, 'body', at))
    expect(useBrush.getState()).toMatchObject({ family: 'wall', kind: 'brick', color: screenFacade().pattern!.cell.parts[0].material.color })
    expect(useHouse.getState().past).toHaveLength(0)
  })

  it('a railing that is no screen, or a screen with no parts, has nothing to paint', () => {
    const doc = house()
    expect(targetAt(doc, { selection: { kind: 'railing', id: 'b' } }, 'body', at)).toBeNull()
    doc.railings.s.facade!.pattern!.cell.parts = []
    expect(targetAt(doc, { selection: { kind: 'railing', id: 's' } }, 'body', at)).toBeNull()
  })
})
