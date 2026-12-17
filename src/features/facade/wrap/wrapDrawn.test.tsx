// v38 (SPEC v38 rules 13 and 18): a wrap in the house: each face draws its stretch of the one layout, cut at the joints,
// every face (walls either way, straight and curved, both sides) turning its front out as three culls it.
import { act } from 'react'
import { InstancedMesh, Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../../core/store'
import type { Facade, HouseDoc, Side } from '../../../core/types'
import { docWith, type Ends } from '../../walls/testDocs'
import { mountScene, type Rig } from '../../walls/testRig'
import { FacadeLayer } from '../FacadeLayer'
import { part, pattern } from '../pattern/patternTestKit'
import { meshWrongWay } from '../pattern/windingTestKit'
import { wrapChain } from './chain'
import { atsAlong, wrapStretches } from './stretch'
import { wrapLayout } from './wrapLayout'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const GAP = 0.05
const finish = { kind: 'painted' as const, color: 'chalk' as const }
const layer = (): Facade => ({
  kind: 'pattern',
  gap: GAP,
  depth: 0.1,
  size: 0.05,
  spacing: 0.15,
  finish,
  // Parts filling an odd-sized cell, so every joint cuts a copy.
  pattern: pattern({ fit: 'fixed', jointX: 0, jointY: 0, cell: { w: 0.27, h: 0.27, d: 0.1, parts: [part({ sx: 0.27, sy: 0.27, material: { kind: 'brick', color: '#b5603c' } })] } }),
})

function wrapped(walls: Record<string, Ends>, wallId: string, side: Side, bulges: Record<string, number> = {}): HouseDoc {
  const doc = docWith(walls)
  for (const [id, bulge] of Object.entries(bulges)) doc.walls[id].bulge = bulge
  const chain = wrapChain(doc, { wallId, side }, () => true)
  const ats = atsAlong(wrapStretches(doc, chain, GAP), 0)
  chain.faces.forEach((face, k) => {
    doc.walls[face.wallId].facade = { ...doc.walls[face.wallId].facade, [face.side]: { ...layer(), wrap: { id: 'w', at: ats[k], back: face.back } } }
  })
  return doc
}

async function drawn(doc: HouseDoc): Promise<Rig> {
  useHouse.getState().load(doc)
  return mountScene(<FacadeLayer />)
}
const patternMeshes = (rig: Rig) => rig.find((o): o is Mesh => o instanceof Mesh && o.name.startsWith('facade:'))
async function until(ready: () => boolean) {
  for (let i = 0; i < 100 && !ready(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
}

describe('a wrap, drawn (SPEC v38 rule 13)', () => {
  const cases: [string, Record<string, Ends>, string, Side, Record<string, number>?][] = [
    ['an L, outside, one wall drawn back', { w: [0, 0, 4, 0], v: [4, 3, 4, 0] }, 'w', 'left'],
    ['an L, inside, one wall drawn back', { w: [0, 0, 4, 0], v: [4, 3, 4, 0] }, 'w', 'right'],
    ['a straight wall and an arc drawn back, outside', { p: [0, 0, 4, 0], q: [4, 4, 4, 0] }, 'p', 'left', { q: 1.2 }],
    ['a straight wall and an arc drawn back, inside', { p: [0, 0, 4, 0], q: [4, 4, 4, 0] }, 'p', 'right', { q: -1.2 }],
    ['two arcs, the first drawn back', { p: [4, 0, 0, 0], q: [4, 0, 4, 4] }, 'q', 'left', { p: 0.8, q: 0.9 }],
  ]
  it.each(cases)('%s: each face its stretch’s whole copies, cut pieces at the joint, every face turned out', async (_, walls, wallId, side, bulges) => {
    const doc = wrapped(walls, wallId, side, bulges)
    const layout = wrapLayout(doc, 'w')!
    expect(layout.faces.length).toBe(2)
    const rig = await drawn(doc)
    await until(() => layout.faces.every((f) => patternMeshes(rig).some((m) => m.name.startsWith(`facade:${f.face.wallId}:${f.face.side}:cut`))))
    for (const { face, drawn: own } of layout.faces) {
      const name = `facade:${face.wallId}:${face.side}`
      const whole = patternMeshes(rig).find((m): m is InstancedMesh => m instanceof InstancedMesh && m.name === `${name}:part0`)
      expect(whole?.count, name).toBe(own.copies.filter((c) => !c.clipped).length)
      expect(patternMeshes(rig).some((m) => m.name.startsWith(`${name}:cut`)), `${name} cut`).toBe(true)
    }
    for (const mesh of patternMeshes(rig)) expect(meshWrongWay(mesh), mesh.name).toBe(0)
    await rig.unmount()
  })
})
