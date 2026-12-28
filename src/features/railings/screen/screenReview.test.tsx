// v36 E2 review: the reviewer's other attacks on the freestanding screen, kept as tests (SPEC v36 rule 14): a kind
// switched and back keeps the edited layer; a copy over three segments is cut on each; a band outside a window draws
// nothing there; a node edit drops a segment's pick box and pattern, and the walker follows.
import { act } from 'react'
import { BufferGeometry, InstancedMesh, Matrix4, Mesh } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID, RAILING_MAX } from '../../../core/constants'
import { emptyDoc } from '../../../core/doc'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { useHouse } from '../../../core/store'
import type { FacadePattern, HouseDoc, Railing } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { PatternFace } from '../../facade/pattern/PatternFace'
import { pattern as kitPattern } from '../../facade/pattern/patternTestKit'
import { mountScene } from '../../walls/testRig'
import { editRailing } from '../railingEdit'
import { railingWalls } from '../railingGeometry'
import { RailingMeshes } from '../RailingMeshes'
import { useRailingSettings } from '../railingSettings'
import { screenFacade } from './screenFace'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const L_NODES = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }]
const screen = (over: Partial<Railing> = {}): Railing => ({ id: 's', levelId: GROUND_LEVEL_ID, nodes: L_NODES, kind: 'screen', height: 2.4, finish: DEFAULT_FINISH.steel(), facade: screenFacade(), ...over })
const withPattern = (railing: Railing, change: (p: FacadePattern) => FacadePattern): Railing => ({ ...railing, facade: { ...railing.facade!, pattern: change(structuredClone(railing.facade!.pattern!)) } })
const docOf = (...railings: Railing[]): HouseDoc => ({ ...emptyDoc(), railings: Object.fromEntries(railings.map((r) => [r.id, r])) })

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: GROUND_LEVEL_ID })
  useRailingSettings.setState({ look: 'plain-bars', height: 1 })
})

describe('kind switching (v36 E2 review)', () => {
  it('screen at 5 m to bars clamps to RAILING_MAX in one step; back to screen keeps the old (edited) layer', () => {
    const edited = withPattern(screen({ height: 5 }), (p) => ({ ...p, jointX: 0.02 }))
    useHouse.getState().load(docOf(edited))
    const steps = useHouse.getState().past.length
    editRailing('s', { kind: 'bars' })
    expect(useHouse.getState().past.length).toBe(steps + 1)
    expect(useHouse.getState().doc.railings.s.height).toBe(RAILING_MAX)
    editRailing('s', { kind: 'screen' })
    expect(useHouse.getState().doc.railings.s.facade?.pattern?.jointX).toBe(0.02)
  })
})

describe('a copy spanning three segments (v36 E2 review)', () => {
  it('draws a cut piece on each of the three segments whose widths add up to the copy', async () => {
    // one 1 m wide cell, short middle segment 0.2 m: copy 0 spans [0,1]; windows [0,0.5] [0.5,0.7] [0.7,3]
    const p = kitPattern({ cell: { w: 1, h: 0.5, d: 0.1, parts: [{ kind: 'box', x: 0, y: 0, z: 0.05, sx: 1, sy: 0.5, sz: 0.1, pitch: 0, yaw: 0, roll: 0, material: { kind: 'concrete', color: '#808080' } }] } })
    const face = { length: 3, height: 0.5, openings: [] }
    const windows = [{ x0: 0, x1: 0.5 }, { x0: 0.5, x1: 0.7 }, { x0: 0.7, x1: 3 }]
    const rig = await mountScene(
      <>
        {windows.map((w, i) => (
          <PatternFace key={i} pattern={p} length={face.length} height={face.height} openings={[]} frame={new Matrix4()} look="new" keyPrefix={`w${i}`} window={w} />
        ))}
      </>,
    )
    const cut = (i: number) => rig.find((o): o is Mesh => o instanceof Mesh && !(o instanceof InstancedMesh) && o.name === `w${i}:cut0`)
    for (let k = 0; k < 100 && ![0, 1, 2].every((i) => cut(i).length); k++) await act(() => new Promise((r) => setTimeout(r, 20)))
    const spans = [0, 1, 2].map((i) => {
      const g = cut(i)[0]?.geometry as BufferGeometry | undefined
      g?.computeBoundingBox()
      return g ? [+g.boundingBox!.min.x.toFixed(4), +g.boundingBox!.max.x.toFixed(4)] : null
    })
    expect(spans[0]).toEqual([0, 0.5])
    expect(spans[1]).toEqual([0.5, 0.7])
    expect(spans[2]?.[0]).toBe(0.7)
    await rig.unmount()
  })

  it('a band wholly outside a window draws nothing on that window, and does not throw', async () => {
    const p = kitPattern({ band: { x0: 0, x1: 1, y0: 0, y1: 0.5 } })
    const rig = await mountScene(<PatternFace pattern={p} length={3} height={0.5} openings={[]} frame={new Matrix4()} look="new" keyPrefix="b" window={{ x0: 2, x1: 3 }} />)
    expect(rig.find((o): o is Mesh => o instanceof Mesh && o.name.startsWith('b:'))).toHaveLength(0)
    await rig.unmount()
  })
})

describe('node edits after creation (v36 E2 review)', () => {
  it('dropping a segment drops its pick box and PatternFace and disposes the pick box geometry', async () => {
    const three = screen({ nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }, { x: 5, z: 2 }] })
    useHouse.getState().load(docOf(three))
    const rig = await mountScene(<RailingMeshes />)
    const picks = () => rig.find((o): o is Mesh => o instanceof Mesh && o.name === 'screen-pick')
    expect(picks()).toHaveLength(3)
    const disposed: string[] = []
    picks().forEach((m, i) => m.geometry.addEventListener('dispose', () => disposed.push(`pick${i}`)))
    await act(async () => {
      useHouse.getState().commit('Move node', (draft) => void (draft.railings.s.nodes = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }]))
    })
    expect(picks()).toHaveLength(2)
    const partsAfter = new Set(rig.find((o): o is InstancedMesh => o instanceof InstancedMesh).map((m) => m.name))
    expect(partsAfter.has('screen:s:2:part0')).toBe(false)
    // the first segment got longer: its box geometry is rebuilt (args change) and the old one disposed; segment 3's box removed
    expect(disposed).toContain('pick2')
    expect(disposed).toContain('pick0')
    // the walker follows
    expect(railingWalls(useHouse.getState().doc.railings.s.nodes, 'screen', useHouse.getState().doc.railings.s)).toHaveLength(2)
    await rig.unmount()
  })
})
