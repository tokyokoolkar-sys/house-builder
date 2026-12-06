import { beforeEach, describe, expect, it } from 'vitest'
import { ROOF_PITCH_DEFAULT } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { selectedEdgeOf, useRoofDraft } from './roofDraft'
import { newRoof } from './room'
import { toolChoices } from './toolChoices'

beforeEach(() => {
  useUI.setState({ selection: null })
  useRoofDraft.setState({ selectedEdge: null, edit: null })
})

describe('the selected edge', () => {
  const roof = { id: 'r', nodes: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }] } as never

  it('is edge 0 until an arrow is used, then the edge of the last arrow used on that roof', () => {
    expect(selectedEdgeOf(roof, useRoofDraft.getState().selectedEdge)).toBe(0)
    useRoofDraft.getState().setSelectedEdge('r', 2)
    expect(selectedEdgeOf(roof, useRoofDraft.getState().selectedEdge)).toBe(2)
  })

  it('is edge 0 for another roof, and stays among the edges when a point has gone', () => {
    useRoofDraft.getState().setSelectedEdge('other', 2)
    expect(selectedEdgeOf(roof, useRoofDraft.getState().selectedEdge)).toBe(0)
    useRoofDraft.getState().setSelectedEdge('r', 7)
    expect(selectedEdgeOf(roof, useRoofDraft.getState().selectedEdge)).toBe(2)
  })

  it('is forgotten when the roof gains or loses a point, since the edges are renumbered', () => {
    const doc = structuredClone(useHouse.getState().doc)
    const square = { id: 'sq', nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] } as never as { id: string; nodes: { x: number; z: number }[] }
    useHouse.setState({ doc: { ...doc, roofs: { [square.id]: square } as never } })
    useRoofDraft.getState().setSelectedEdge(square.id, 2)
    useHouse.setState({ doc: { ...doc, roofs: { [square.id]: { ...square } } as never } })
    expect(useRoofDraft.getState().selectedEdge).toEqual({ roofId: square.id, index: 2 })
    useHouse.setState({ doc: { ...doc, roofs: { [square.id]: { ...square, nodes: square.nodes.slice(1) } } as never } })
    expect(useRoofDraft.getState().selectedEdge).toBeNull()
  })

  it('is kept when the same roof is selected again', () => {
    useUI.getState().setSelection({ kind: 'roof', id: 'r' })
    useRoofDraft.getState().setSelectedEdge('r', 2)
    useUI.getState().setSelection({ kind: 'roof', id: 'r' })
    expect(useRoofDraft.getState().selectedEdge).toEqual({ roofId: 'r', index: 2 })
  })

  it('is forgotten when the selection changes', () => {
    useRoofDraft.getState().setSelectedEdge('r', 2)
    useUI.getState().setSelection({ kind: 'roof', id: 'r' })
    expect(useRoofDraft.getState().selectedEdge).toBeNull()
    useRoofDraft.getState().setSelectedEdge('r', 1)
    useUI.getState().setSelection(null)
    expect(useRoofDraft.getState().selectedEdge).toBeNull()
  })
})

describe('what the roof tool gives a new roof', () => {
  const outline = { nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }], bulges: [0, 0, 0, 0] }

  it('puts the tool\'s overhang on every edge and its two pitches on the two slopes', () => {
    useUI.getState().setRoofSettings({ overhang: 0.6 })
    useUI.getState().setRoofPitchDeg(40)
    useUI.getState().setRoofPitchDegB(25)
    const roof = newRoof('r', outline, { ...toolChoices(), style: 'gable' })
    expect(roof.overhangs).toEqual([0.6, 0.6, 0.6, 0.6])
    expect([roof.pitchDeg, roof.pitchDegB]).toEqual([40, 25])
  })

  it('gives a cone one pitch', () => {
    useUI.getState().setRoofPitchDeg(40)
    useUI.getState().setRoofPitchDegB(25)
    expect(newRoof('r', outline, { ...toolChoices(), style: 'cone' }).pitchDegB).toBe(40)
  })

  it('turning the ridge brings slope B back level with slope A', () => {
    useUI.setState({ roofPitchDeg: ROOF_PITCH_DEFAULT, roofPitchDegB: 20 })
    useUI.getState().toggleRoofRidge()
    expect(useUI.getState().roofPitchDegB).toBe(ROOF_PITCH_DEFAULT)
  })
})
