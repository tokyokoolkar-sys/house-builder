import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { docWith } from '../walls/testDocs'
import { targetAt } from './brush'
import { useBrush } from './brushStore'
import { addToStroke, endStroke, pickUp, samples } from './stroke'

const side = (part: 'sideA' | 'sideB') =>
  targetAt(useHouse.getState().doc, { selection: { kind: 'wall', id: 'w' } }, part, { x: 0, z: 0 })

beforeEach(() => {
  const doc = docWith({ w: [-2, 0, 2, 0] })
  doc.walls.w.finish.left = { kind: 'brick', color: '#a85d42' }
  useHouse.getState().load(doc)
  useBrush.setState({ family: 'wall', kind: 'plaster', color: 'sage', colourOnly: false, stroke: [] })
})

describe('the stroke', () => {
  it('paints what it passed over in one step when let go, and is then empty', () => {
    addToStroke(side('sideA'))
    addToStroke(null)
    addToStroke(side('sideB'))
    addToStroke(side('sideA'))
    expect(useHouse.getState().past).toHaveLength(0)
    endStroke()
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Paint 2 parts'])
    expect(useBrush.getState().stroke).toEqual([])
  })

  it('looks under every few pixels of a fast move, ending where the pointer is', () => {
    const points = samples({ x: 0, y: 0 }, { x: 60, y: 0 })
    expect(points).toHaveLength(10)
    expect(points.at(-1)).toEqual({ x: 60, y: 0 })
  })
})

describe('picking up', () => {
  it("loads the part's finish and colour, with no commit", () => {
    pickUp(side('sideA'))
    expect(useBrush.getState()).toMatchObject({ family: 'wall', kind: 'brick', color: '#a85d42' })
    expect(useHouse.getState().past).toHaveLength(0)
  })
})
