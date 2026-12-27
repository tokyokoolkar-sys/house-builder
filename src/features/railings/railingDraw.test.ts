// What a press, a move and a release of the Railing tool mean (SPEC v55 rule 48).
import { describe, expect, it } from 'vitest'
import type { EdgeCandidate } from './railingEdges'
import { edgeLit, letGo, type RailingPress } from './railingDraw'

const at = (x: number, z: number) => ({ x, z })
const edge: EdgeCandidate = { along: { kind: 'floor', id: 'f', edge: 0 }, levelId: 'ground', nodes: [at(0, 0), at(4, 0)], base: 0.6, y: 0.6 }
const press = (patch: Partial<RailingPress> = {}): RailingPress => ({ from: at(1, 0), edge: null, dragged: false, ...patch })

describe('the edge that lights up', () => {
  it('is the one near the pointer, before any point is set', () => {
    expect(edgeLit(edge, { drawing: false, ctrlKey: false, corner: false })).toBe(edge)
    expect(edgeLit(null, { drawing: false, ctrlKey: false, corner: false })).toBeNull()
  })

  it('is none once a point is set, with Ctrl held, or where points catch a corner', () => {
    expect(edgeLit(edge, { drawing: true, ctrlKey: false, corner: false })).toBeNull()
    expect(edgeLit(edge, { drawing: false, ctrlKey: true, corner: false })).toBeNull()
    expect(edgeLit(edge, { drawing: false, ctrlKey: false, corner: true })).toBeNull()
  })
})

describe('letting go', () => {
  it('without a move: all of a lit edge, or else the first point', () => {
    expect(letGo(press({ edge }), at(1, 0))).toEqual({ lay: 'edge', edge })
    expect(letGo(press(), at(1, 0))).toEqual({ lay: 'point', at: at(1, 0) })
  })

  it('after a move: one straight piece from the press, on part of an edge too, standing where the edge does', () => {
    expect(letGo(press({ dragged: true }), at(3, 0))).toEqual({ lay: 'piece', nodes: [at(1, 0), at(3, 0)], edge: null })
    expect(letGo(press({ dragged: true, edge }), at(3, 0))).toEqual({ lay: 'piece', nodes: [at(1, 0), at(3, 0)], edge })
  })

  it('after a move back to the press: nothing', () => {
    expect(letGo(press({ dragged: true, edge }), at(1, 0.05))).toBeNull()
  })
})
