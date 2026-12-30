import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FloorShape, Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { newRoof } from '../roofs/room'
import { addFreeEdgeRailings, editRailing, finishRailing, setRailingLook } from './railingEdit'
import type { RailingLook } from './railingLook'
import { FIRST_RAILING, useRailingSettings } from './railingSettings'

const square = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]
const floor: FloorShape = { id: 'f', levelId: GROUND_LEVEL_ID, nodes: square, finish: { kind: 'oak', color: 'chalk' }, height: 1.2, sideFinish: { kind: 'plaster', color: 'chalk' } }

const railing: Railing = { id: 'r', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'bars', height: 1, finish: { kind: 'metal', color: 'ink' } }

beforeEach(() => {
  const doc = { ...emptyDoc(), floors: { f: floor }, railings: { r: railing } }
  useHouse.getState().load(doc)
  useUI.setState({ selection: null, selected: [] })
  useRailingSettings.setState(FIRST_RAILING)
})

describe('railing commits', () => {
  it('adds a railing on every free edge of a floor in one commit, and nothing the second time', () => {
    expect(addFreeEdgeRailings({ kind: 'floor', id: 'f' })).toBe(true)
    const after = Object.keys(useHouse.getState().doc.railings).length
    expect(after).toBe(2)
    // The first press railed the whole outline; the second has nothing to add.
    expect(addFreeEdgeRailings({ kind: 'floor', id: 'f' })).toBe(false)
    expect(Object.keys(useHouse.getState().doc.railings)).toHaveLength(after)
  })

  it('edits a railing height within RAILING_MIN..RAILING_MAX, one commit per change', () => {
    editRailing('r', { height: 9 })
    expect(useHouse.getState().doc.railings.r.height).toBe(1.5)
    editRailing('r', { kind: 'glass' })
    expect(useHouse.getState().doc.railings.r.kind).toBe('glass')
  })

  it('a kind change pulls the height into the new kind\'s range, one undo step (SPEC v19 rule 7)', () => {
    editRailing('r', { kind: 'picket' })
    editRailing('r', { height: 1.8 })
    expect(useHouse.getState().doc.railings.r).toMatchObject({ kind: 'picket', height: 1.8 })
    const steps = useHouse.getState().past.length
    editRailing('r', { kind: 'bars' })
    expect(useHouse.getState().doc.railings.r).toMatchObject({ kind: 'bars', height: 1.5 })
    expect(useHouse.getState().past.length).toBe(steps + 1)
    useHouse.getState().undo()
    expect(useHouse.getState().doc.railings.r).toMatchObject({ kind: 'picket', height: 1.8 })
  })

  it('finishes a railing through its points, needing two', () => {
    expect(finishRailing([{ x: 1, z: 1 }])).toBe(false)
    expect(finishRailing([{ x: 1, z: 1 }, { x: 3, z: 1 }])).toBe(true)
    const added = Object.values(useHouse.getState().doc.railings).find((r) => r.nodes[0].x === 1)
    expect(added).toMatchObject({ levelId: GROUND_LEVEL_ID, kind: 'bars', height: 1 })
  })

  it('lays next the picture in the hand, as high as a railing was made by hand (SPEC v57 rule 9)', () => {
    useRailingSettings.setState({ look: 'glass', height: 1 })
    editRailing('r', { height: 1.23 })
    setRailingLook('r', 'steelWood')
    expect(useRailingSettings.getState()).toEqual({ look: 'glass', height: 1.23 })
    finishRailing([{ x: 8, z: 0 }, { x: 9, z: 0 }])
    expect(Object.values(useHouse.getState().doc.railings).at(-1)).toMatchObject({ style: 'glass', height: 1.23 })
  })

  it('a railing, a fence and a screen each say nothing of how high the others are', () => {
    const next = (look: RailingLook) => {
      setRailingLook('r', look)
      editRailing('r', { height: 1.3 })
      return useRailingSettings.getState().height
    }
    useRailingSettings.setState({ look: 'glass', height: 1 })
    expect([next('plain-picket'), next('plain-screen'), next('classic')]).toEqual([1, 1, 1.3])
    useRailingSettings.setState({ look: 'plain-wire', height: 1 })
    expect([next('glass'), next('plain-screen'), next('plain-picket')]).toEqual([1, 1, 1.3])
    useRailingSettings.setState({ look: 'plain-screen', height: 2.4 })
    expect([next('glass'), next('plain-picket'), next('plain-screen')]).toEqual([2.4, 2.4, 1.3])
  })

  it('lays nothing after one that follows another part, whose height is not its own', () => {
    useRailingSettings.setState({ look: 'glass', height: 1 })
    useHouse.getState().commit('Follow', (draft) => void (draft.railings.r.follower = 'x'))
    editRailing('r', { height: 1.4 })
    expect(useRailingSettings.getState()).toEqual({ look: 'glass', height: 1 })
  })

  describe('on free edges (SPEC v55 rule 49)', () => {
    const laid = () => Object.values(useHouse.getState().doc.railings).filter(({ id }) => id !== 'r')
    const roofed = () => {
      const doc = emptyDoc()
      doc.roofs.t = newRoof('t', { nodes: square, bulges: [0, 0, 0, 0] }, { levelId: GROUND_LEVEL_ID, style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0, baseOffset: 0, slabThickness: 0.2 })
      useHouse.getState().load(doc)
    }

    it('lays what the tool used last, its height too, on a roof as on a floor', () => {
      for (const [source, begin] of [[{ kind: 'floor', id: 'f' }, () => {}], [{ kind: 'roof', id: 't' }, roofed]] as const) {
        begin()
        useRailingSettings.setState({ look: 'steelWood', height: 1.23 })
        expect(addFreeEdgeRailings(source)).toBe(true)
        expect(laid().length).toBeGreaterThan(0)
        for (const railing of laid()) expect(railing).toMatchObject({ style: 'steelWood', kind: 'bars', height: 1.23 })
        expect(laid()[0].base).toBeGreaterThan(1)
      }
    })

    it('lays White classic after a screen, at a height a railing may have', () => {
      useRailingSettings.setState({ look: 'plain-screen', height: 2.4 })
      addFreeEdgeRailings({ kind: 'floor', id: 'f' })
      expect(laid().length).toBeGreaterThan(0)
      for (const railing of laid()) expect(railing).toMatchObject({ style: 'classic', kind: 'bars', height: 1 })
      // The tool still holds the screen.
      expect(useRailingSettings.getState()).toEqual({ look: 'plain-screen', height: 2.4 })
    })
  })
})
