// SPEC v55 rule 37: the bar keeps clear of the rings in edit mode; a shape's own stand up and lie down.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { newShape } from '../shapes/shapeRules'
import { ringPoints } from './ringPoints'

beforeEach(() => {
  const doc = emptyDoc()
  doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: 2, z: 0 })
  doc.shapes.t = newShape('t', 'ground', 'box', 'solid', { x: -2, z: 0 })
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing: true, activeLevelId: 'ground' })
})

const heights = () => ringPoints().map(({ y }) => y)

describe('the rings the bar keeps clear of', () => {
  it('are all of a shape alone, the upright ones too, which reach above it', () => {
    useUI.getState().setSelected([{ kind: 'shape', id: 's' }])
    expect(ringPoints()).toHaveLength(3 * 16)
    expect(Math.max(...heights())).toBeGreaterThan(useHouse.getState().doc.shapes.s.size.y)
  })

  it('are the one flat ring of several', () => {
    useUI.getState().setSelected([{ kind: 'shape', id: 's' }, { kind: 'shape', id: 't' }])
    expect(ringPoints()).toHaveLength(16)
    expect(new Set(heights()).size).toBe(1)
  })

  it('are none out of edit mode, where the bar may cross the thin one', () => {
    useUI.setState({ editing: false })
    useUI.getState().setSelected([{ kind: 'shape', id: 's' }])
    expect(ringPoints()).toEqual([])
  })
})
