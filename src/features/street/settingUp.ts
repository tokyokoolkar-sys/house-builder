// v57: what a street is drawn with, set up some at a time before it shows. three makes the buffers and the bindings of a mesh when
// it first draws it, and the picture in which a street came had hundreds of them to make: 50 to 71 ms for the first of a visit. So
// its meshes are drawn a few in each picture before that with a count of nought: three then makes everything, and draws nothing.
import type { Mesh, Object3D } from 'three'

/** as many as a picture has room for */
const A_PICTURE = 40

/** Lines have no count of their own; three goes by one that is given to them all the same. */
type Drawn = Object3D & Partial<Pick<Mesh, 'geometry' | 'count'>>

export interface SettingUp {
  /** Before each picture: the next few are set up in it. True once all have been in one. */
  step: () => boolean
  /** All of it is drawn as it is. */
  done: () => void
}

/** Sets up all that is drawn under `root`, and what comes in there meanwhile. Nothing of it is to be seen until `done`. */
export function setUp(root: Object3D): SettingUp {
  const all = new Set<Drawn>()
  const waiting: Drawn[] = []
  const takeNew = () =>
    root.traverse((object: Drawn) => {
      if (!object.geometry || all.has(object)) return
      all.add(object)
      waiting.push(object)
      Object.assign(object, { visible: false, count: 0 })
    })
  takeNew()
  root.visible = true
  return {
    step: () => {
      takeNew()
      const next = waiting.splice(0, A_PICTURE)
      for (const object of next) object.visible = true
      return next.length === 0
    },
    done: () => all.forEach((object) => Object.assign(object, { visible: true, count: 1 })),
  }
}
