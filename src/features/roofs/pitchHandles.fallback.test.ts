// v49 (the phase 3 review): a mansard whose split fails is drawn as its hip at its lower pitch (mansardPieces), so it
// gets one handle, its lower pitch's, on its largest face; never an upper one on a face its upper pitch does not draw.
import { expect, it, vi } from 'vitest'
import { levelTop } from '../../core/levels'
import '../../core/pick'
import { docWith } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import { asMansard } from './mansard'
import { pitchHandles } from './pitchHandles'
import { newRoof, roofOutlineOfRoom } from './room'
import { roofFacesOf } from './roofEdges'
import { roofSurfaceAt } from './surface'
import { toolChoices } from './toolChoices'

vi.mock('./pitched', async (actual) => {
  const real = await actual<typeof import('./pitched')>()
  return { ...real, mansardPieces: (...args: Parameters<typeof real.hipPieces>) => real.hipPieces(...args) }
})

it('a mansard drawn as its hip: one handle, its lower pitch, on its largest face', () => {
  const doc = docWith({ s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] })
  const room = roomsFor(doc, 'ground')[0]
  doc.roofs.r = asMansard(newRoof('r', roofOutlineOfRoom(room.outline), { ...toolChoices(), levelId: 'ground', style: 'mansard' }))
  const handles = pitchHandles(doc.roofs.r, levelTop(doc, 'ground'), roofFacesOf(doc, doc.roofs.r))
  expect(handles.map((handle) => handle.kind)).toEqual(['lower'])
  const [{ at }] = handles
  const top = (x: number, z: number) => roofSurfaceAt(doc, doc.roofs.r, { x, z })!.top
  const d = 0.01
  const tan = Math.hypot((top(at.x + d, at.z) - top(at.x - d, at.z)) / (2 * d), (top(at.x, at.z + d) - top(at.x, at.z - d)) / (2 * d))
  expect((Math.atan(tan) * 180) / Math.PI).toBeCloseTo(doc.roofs.r.pitchDeg, 3)
  // On a long side (6 m), the largest face.
  expect(Math.abs(at.z - 2)).toBeGreaterThan(0.5)
})

it('keeps it so when a taller wall cuts its faces back (v49 phase 4)', () => {
  // An L along a wall of the level above. Its cut faces stay untagged (clipFaces' tag, tested in lowerRoofs.test).
  const doc = docWith({})
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 2.8 }]
  doc.walls.up = { ...docWith({ up: [0, 0, 0, 6] }).walls.up, levelId: 'l1' }
  const nodes = [{ x: -5, z: -4 }, { x: -2, z: -4 }, { x: -2, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5, z: 6 }]
  doc.roofs.r = asMansard(newRoof('r', { nodes, bulges: nodes.map(() => 0) }, { ...toolChoices(), levelId: 'ground', style: 'mansard' }))
  const faces = roofFacesOf(doc, doc.roofs.r)
  expect(faces?.some((face) => face.stop !== undefined)).toBe(true)
  expect(pitchHandles(doc.roofs.r, levelTop(doc, 'ground'), faces).map((handle) => handle.kind)).toEqual(['lower'])
})
