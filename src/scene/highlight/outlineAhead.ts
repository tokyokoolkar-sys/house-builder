// The first time something lit up under the pointer, three made all the outline draws with in that one frame: nine
// shaders, its pictures, and render data for every mesh in the scene. That stopped the picture for 50 to 150 ms. So
// each outline is drawn before it is needed, at no strength, when nobody sees it wait: with the first pictures, as the
// page comes to rest (EffectsGPU), and while Bounced light makes the meshes' render data again, a batch a picture.
// Another camera (Plan, Elevation) comes with outlines of its own, and those wait for the rest: made during the switch,
// they would be one more long picture in it.
import { Frustum, Matrix4, type Camera, type InstancedMesh, type Material, type Mesh, type Object3D } from 'three'
import { uniform } from 'three/tsl'
import type { OutlineOver } from './outlineOver'

type Which = 'soft' | 'strong'

const STRENGTH = { soft: 5, strong: 3 }
/** how strongly each outline shows: 0 while it is drawn ahead */
export const OUTLINE_SHOWN = { soft: uniform(STRENGTH.soft), strong: uniform(STRENGTH.strong) }

/**
 * The first two drawn meshes of each sort that three outlines with a shader or a pipeline of its own: plain, one of many
 * copies, coloured copies, and any of them mirrored. (A material that moves its corners would be another sort; the app
 * has none.)
 */
export function twoOfEachSort(scene: Object3D, camera: Camera): Mesh[][] {
  const view = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    camera.coordinateSystem,
    camera.reversedDepth,
  )
  const sorts = new Map<string, Mesh[]>()
  scene.traverseVisible((object) => {
    const mesh = object as Mesh & Partial<InstancedMesh>
    if (!mesh.isMesh || !mesh.layers.test(camera.layers)) return
    const sort = `${mesh.isInstancedMesh ?? false} ${!!mesh.instanceColor} ${mesh.matrixWorld.determinant() < 0}`
    const found = sorts.get(sort) ?? []
    if (found.length === 2 || !([mesh.material].flat() as (Material | null)[]).some((material) => material?.visible)) return
    if (!mesh.frustumCulled || view.intersectsObject(mesh)) sorts.set(sort, [...found, mesh])
  })
  return [...sorts.values()]
}

/** which outlines wait to be drawn once unseen, in turn; for the page, as there is one canvas */
const waiting = new Set<Which>()
/** the outlines came with another camera, and nothing is made for them before the page rests */
let holding = false

/** Both are drawn unseen once more, one a picture; asked at every picture, they take turns. */
export function outlinesAgain(): void {
  holding = false
  waiting.add('soft').add('strong')
}

/** Other outlines took the place of the ones before: they wait until outlinesAgain is asked for. */
export function outlinesReplaced(): void {
  holding = true
  waiting.clear()
}

/** Meshes lost their render data, and with it what the outlines had made for them. */
export function outlinesLost(): void {
  if (!holding) outlinesAgain()
}

/** Draws the picture by `render`, with the next outline that waits in it, unseen. */
export function drawWithOutline(outlines: Record<Which, OutlineOver>, scene: Object3D, camera: Camera, render: () => void): void {
  const [which] = waiting
  const showing = which && outlines[which].selectedObjects.length > 0
  const sorts = which && !showing ? twoOfEachSort(scene, camera) : []
  // What an outline holds is left out of the depth it draws. So the two hold different meshes, and one that is alone of
  // its sort is held by one and drawn into the depth by the other.
  const others = which === 'strong' ? sorts.flatMap(([, second]) => second ?? []) : []
  const meshes = others.length ? others : sorts.map(([first]) => first)
  // One that shows something is being drawn already. With nothing in the picture yet, it waits for one that has.
  if (showing || meshes.length) waiting.delete(which)
  if (!showing && !meshes.length) return render()
  // What it is drawn for now is all the house's render data, so none is left out of its depth (outlineOver.ts).
  outlines[which].whole = true
  if (!showing) {
    outlines[which].selectedObjects = meshes
    OUTLINE_SHOWN[which].value = 0
  }
  try {
    render()
  } finally {
    outlines[which].whole = false
    if (!showing) outlines[which].selectedObjects = []
    OUTLINE_SHOWN[which].value = STRENGTH[which]
  }
}
