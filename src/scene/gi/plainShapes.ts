// v57: makes shaders ahead where Bounced light does not: with that off, and in Classic. As DDGISystem.compileShapes does it, but without
// the probes' mark, and what it makes them for is kept until the look or the setting changes.
import { Group, Scene, type Camera, type Material, type Mesh } from 'three'
import { copyNodeSlots } from '../../features/catalog/nodeSlots'
import { copyLens } from '../../features/glass/lens'
import { compileTarget, compileThrough, onceNoneIsLost, sceneLights, type CompilingRenderer } from './compileThrough'

/** One of its own: the thing's goes with the thing, and three lets go of a shader with its material. */
export function ownCopy(material: Material): Material {
  const copy = material.clone()
  copyLens(material, copy)
  copyNodeSlots(material, copy)
  return copy
}

export class PlainShapes {
  private readonly renderer: CompilingRenderer
  private readonly scene: Scene
  private readonly camera: () => Camera
  /** by sort: whether it is made, once that is known; one that fails goes, to be asked for again */
  private readonly made = new Map<string, Promise<boolean>>()
  private readonly proxy = new Scene()
  private readonly target = compileTarget()
  private kept: Mesh[] = []
  private disposed = false
  /** how many compiles run or wait */
  private busy = 0

  constructor(renderer: CompilingRenderer, scene: Scene, camera: () => Camera) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
  }

  /**
   * `root` holds stand-ins keyed by `userData.shapeKey` (shapesAhead); one whose key was made already is left out. Whether they are made:
   * not once this is let go of.
   */
  async compileShapes(root: Group): Promise<boolean> {
    // In a task of its own, never inside a frame: its compile state stands on the renderer until its first wait (DDGISystem.advanceSwitch).
    await new Promise((resolve) => setTimeout(resolve))
    if (this.disposed) return false
    const group = new Group()
    group.matrixWorldAutoUpdate = false
    const keys: string[] = []
    const others = new Set<Promise<boolean>>()
    for (const mesh of [...root.children] as Mesh[]) {
      const key = String(mesh.userData.shapeKey)
      if (keys.includes(key)) continue
      const other = this.made.get(key)
      if (other) {
        others.add(other)
        continue
      }
      keys.push(key)
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(ownCopy) : ownCopy(mesh.material)
      group.children.push(mesh)
      this.kept.push(mesh)
    }
    if (keys.length > 0) {
      const own = this.compile(group)
      for (const key of keys) this.made.set(key, own)
      own.catch(() => keys.forEach((key) => this.made.delete(key)))
      others.add(own)
    }
    return (await Promise.all(others)).every(Boolean)
  }

  private async compile(group: Group): Promise<boolean> {
    this.busy++
    try {
      return (await compileThrough(this.renderer, this.scene, this.target, group, this.camera().clone(), this.proxy, sceneLights(this.renderer, this.scene), () => !this.disposed)) && !this.disposed
    } finally {
      this.busy--
      if (this.disposed) this.release()
    }
  }

  /** three lets go of what it made for them: once no compile runs, for one goes on making more until its end. */
  private release() {
    if (this.busy > 0) return
    const { kept } = this
    this.kept = []
    onceNoneIsLost(() => {
      for (const mesh of kept) {
        for (const material of [mesh.material].flat()) material.dispose()
        mesh.geometry.dispose()
      }
      this.target.dispose()
    })
  }

  dispose() {
    this.disposed = true
    this.release()
  }
}
