// v51 (SPEC v51 rule 1): the sun's shadow is drawn again only when something in it changed. What changed is read from the
// casting meshes themselves just before the scene is drawn, so nothing the app does has to say so: a drag, undo, the
// cutaway, a part that arrives late are all a mesh that moved, came, went or got another shape.
import { useThree } from '@react-three/fiber'
import { useEffect, type RefObject } from 'react'
import { DoubleSide, Vector3, type BufferGeometry, type DirectionalLight, type InstancedMesh, type Material, type Mesh, type Object3D, type Scene } from 'three'
import { fitStreet, STREET_LAYER, towardsSun } from './streetShadow'

const toSun = new Vector3()

/** One long list of numbers, compared with the last one as it is written. */
class Trace {
  private values: number[] = []
  private at = 0
  private changed = false

  add(value: number): void {
    if (this.values[this.at] !== value) {
      this.values[this.at] = value
      this.changed = true
    }
    this.at += 1
  }

  /** Whether anything differed since the last call, a longer or shorter list included; then starts over. */
  finish(): boolean {
    const changed = this.changed || this.values.length !== this.at
    this.values.length = this.at
    this.at = 0
    this.changed = false
    return changed
  }
}

function addGeometry(trace: Trace, geometry: BufferGeometry): void {
  trace.add(geometry.id)
  const position = geometry.attributes.position as { version?: number; data?: { version: number } } | undefined
  trace.add(position?.version ?? position?.data?.version ?? -1)
  // v57: Bounced light's search tree gives a shape without an index one of its own, of the same triangles: no other shadow. It was drawn
  // twice more some time after each wall let go.
  trace.add(geometry.index?.version ?? 0)
  trace.add((geometry.index ?? geometry.attributes.position)?.count ?? 0)
  trace.add(geometry.drawRange.start)
  trace.add(geometry.drawRange.count)
}

/** What of a material reaches a shadow: which sides are drawn, and holes cut by a picture. */
function addMaterial(trace: Trace, material: Material): void {
  const { alphaMap, map } = material as Material & { alphaMap?: { version: number; id: number } | null; map?: { version: number; id: number } | null }
  trace.add(material.id)
  // WebGL draws a see-through two-sided material in two passes, and counts a version for each of them, every frame.
  trace.add(material.transparent && material.side === DoubleSide && !material.forceSinglePass ? -1 : material.version)
  trace.add(material.visible ? 1 : 0)
  trace.add(material.side)
  trace.add(material.shadowSide ?? -1)
  trace.add(material.alphaTest)
  const holes = alphaMap ?? (material.alphaTest > 0 ? map : null)
  trace.add(holes ? holes.id : -1)
  trace.add(holes ? holes.version : -1)
}

function addCaster(trace: Trace, mesh: Mesh): void {
  trace.add(mesh.id)
  // v57: nought while it is only being set up (features/street/settingUp.ts): then it casts nothing yet.
  trace.add(mesh.count)
  // The last row of a placed mesh's matrix never changes.
  const at = mesh.matrixWorld.elements
  for (let i = 0; i < 16; i += 1) if (i % 4 !== 3) trace.add(at[i])
  addGeometry(trace, mesh.geometry)
  if (Array.isArray(mesh.material)) for (const material of mesh.material) addMaterial(trace, material)
  else addMaterial(trace, mesh.material)
  const many = mesh as InstancedMesh
  if (many.isInstancedMesh) trace.add(many.instanceMatrix.version)
}

function eachCaster(object: Object3D, take: (mesh: Mesh) => void): void {
  if (!object.visible) return
  if (object.castShadow && (object as Mesh).isMesh) take(object as Mesh)
  for (const child of object.children) eachCaster(child, take)
}

function addSun(trace: Trace, sun: DirectionalLight): void {
  for (const value of sun.matrixWorld.elements) trace.add(value)
  for (const value of sun.target.matrixWorld.elements) trace.add(value)
  for (const value of sun.shadow.camera.projectionMatrix.elements) trace.add(value)
  trace.add(sun.shadow.mapSize.x)
  trace.add(sun.shadow.mapSize.y)
}

let castersChanged = -Infinity
/** v55: when something of the house that casts was last drawn changed (performance.now()): Bounced light keeps out of such pictures. */
export const castersChangedAt = (): number => castersChanged

let lost = false
/**
 * v57: render data of casters was thrown away, their shadows' with it (Bounced light coming on, a batch at a time). The
 * shadow is then drawn once more, though nothing in it changed, and makes the batch's again: left to the next thing that
 * moves, it made that of the whole house in one picture, the first of a drag (60 ms in the 40-room house).
 */
export const shadowsLost = (): void => void (lost = true)

/**
 * Keeps `sun`'s shadow from being drawn when nothing in it changed since it last was. `onChange` hears of each change,
 * and whether it was the house's, not the sun's alone. v53: the same for `street`, the light whose shadow is the
 * street's (streetShadow.ts), which it fits as well: it has casters of its own, and follows only where the sun stands,
 * so neither shadow is drawn for the other's sake.
 * `canvas` tells of a WebGL context lost and given back, its pictures empty. Returns what gives the shadow back to
 * three, drawn every frame.
 */
export function keepShadow(sun: DirectionalLight, scene: Scene, onChange?: (house: boolean) => void, canvas?: EventTarget, street?: DirectionalLight): () => void {
  const light = new Trace()
  const casters = new Trace()
  const daylight = new Trace()
  const neighbours = new Trace()
  let drawnTo: unknown = null
  let streetDrawnTo: unknown = null
  sun.shadow.autoUpdate = false
  sun.shadow.needsUpdate = true
  const { name } = scene
  // three calls this once every matrix is up to date and before any shadow is drawn, in both renderers.
  const look = () => {
    // v57: the outlines draw the scene twice more, under names of their own, with no light in it: nothing to look for there.
    if (scene.name !== name) return
    addSun(light, sun)
    const ofStreet: Mesh[] = []
    eachCaster(scene, (mesh) => {
      if (mesh.layers.isEnabled(STREET_LAYER)) ofStreet.push(mesh)
      else addCaster(casters, mesh)
    })
    const house = casters.finish()
    if (house) castersChanged = performance.now()
    const changed = light.finish() || house
    const again = lost
    lost = false
    // A shadow map not made yet, or made anew, has nothing in it.
    const map = sun.shadow.map
    if (changed || again || map === null || map !== drawnTo) sun.shadow.needsUpdate = true
    drawnTo = map
    const streetChanged = street !== undefined && lookAtStreet(street, ofStreet, again)
    if (changed || streetChanged) onChange?.(house)
  }
  const lookAtStreet = (its: DirectionalLight, meshes: readonly Mesh[], again: boolean): boolean => {
    // Rounded: the sun's light stands elsewhere for another house, and its direction, worked out again, is a hair off.
    for (const value of towardsSun(sun, toSun)) daylight.add(Math.round(value * 1e6))
    for (const mesh of meshes) addCaster(neighbours, mesh)
    const moved = neighbours.finish()
    const changed = daylight.finish() || moved
    if (changed) fitStreet(its, sun, meshes)
    const { map } = its.shadow
    if (changed || again || map === null || map !== streetDrawnTo) its.shadow.needsUpdate = true
    streetDrawnTo = map
    return changed
  }
  scene.onBeforeRender = look
  const restored = () => {
    drawnTo = streetDrawnTo = null
    onChange?.(true)
  }
  canvas?.addEventListener('webglcontextrestored', restored)
  return () => {
    canvas?.removeEventListener('webglcontextrestored', restored)
    if (scene.onBeforeRender === look) scene.onBeforeRender = () => {}
    sun.shadow.autoUpdate = true
  }
}

/** Keeps the shadow of the sun this component draws, and the street's. */
export function useKeptShadow(sun: RefObject<DirectionalLight | null>, onChange?: (house: boolean) => void, street?: DirectionalLight): void {
  const scene = useThree((s) => s.scene)
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(() => (sun.current ? keepShadow(sun.current, scene, onChange, canvas, street) : undefined), [sun, scene, onChange, canvas, street])
}
