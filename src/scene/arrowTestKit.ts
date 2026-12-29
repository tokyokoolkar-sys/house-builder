// Helpers for tests that drag an ArrowHandle through the real event system (see ArrowHandle.test.tsx).
// The test camera looks straight down from 20 m: fine for flat arrows. An arrow pointing up needs `sideView`.
import { Vector3, type BoxGeometry, type Mesh } from 'three'
import { SIZE, type Rig, type World } from '../features/walls/testRig'
import { useNumbers, type NumberEntry } from './handleNumbers'

/** v57: what the number of the handle that is held says; none while none is. */
export const heldNumbers = (): (string | null)[] => useNumbers.getState().entries.filter(({ props }) => props.held).map((entry) => entry.reads())

/** v57: the number of a handle, by the handle's name. */
export function numberOf(name: string): NumberEntry {
  const entry = useNumbers.getState().entries.find(({ props }) => props.name === name)
  if (!entry) throw new Error(`no number at ${name}`)
  return entry
}

/** The camera looking along -z from 12 m in front of the origin, so that up is up on the screen. */
export function sideView(rig: Rig, lookAt: World = [0, 1.5, 0]) {
  const camera = rig.camera()
  camera.position.set(lookAt[0], lookAt[1], lookAt[2] + 12)
  camera.up.set(0, 1, 0)
  camera.lookAt(...lookAt)
  camera.updateMatrixWorld()
}

/** The middle of an arrow's hit box, to press on; undefined when there is no such arrow. */
export function arrowCentre(rig: Rig, name: string): World | undefined {
  const [hit] = rig.find((o): o is typeof o => o.name === `arrow:${name}`)
  if (!hit) return undefined
  const at = hit.getWorldPosition(new Vector3())
  return [at.x, at.y, at.z]
}

/** Where an arrow's hit box begins, at its tail end on the arrow's line, where the drawn arrow begins too; undefined when there is no such arrow. */
export function arrowStart(rig: Rig, name: string): World | undefined {
  const [hit] = rig.find((o): o is Mesh => o.name === `arrow:${name}`)
  if (!hit) return undefined
  const { height } = (hit.geometry as BoxGeometry).parameters
  return hit.localToWorld(new Vector3(0, -height / 2, 0)).toArray()
}

/** How far apart two points show on the rig's screen, in pixels. Run a frame first, so arrows are sized for the camera. */
export function pixelsApart(rig: Rig, a: World, b: World): number {
  const [p, q] = [a, b].map((point) => new Vector3(...point).project(rig.camera()))
  return (Math.hypot(p.x - q.x, p.y - q.y) * SIZE) / 2
}

/** Press on the arrow, move to each point, release (the window's pointerup ends the drag). */
export async function dragArrow(rig: Rig, name: string, by: World[]) {
  const from = arrowCentre(rig, name)
  if (!from) throw new Error(`no arrow:${name}`)
  await rig.send('Down', from, 1)
  for (const [x, y, z] of by) await rig.send('Move', [from[0] + x, from[1] + y, from[2] + z], 1)
  const last = by.at(-1) ?? [0, 0, 0]
  await rig.send('Up', [from[0] + last[0], from[1] + last[1], from[2] + last[2]])
  window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
}
