// v57: what a street is drawn with, set up some at a time before it shows. three makes the buffers and the bindings of a mesh when
// it first draws it, and the picture in which a street came had hundreds of them to make: 50 to 71 ms for the first of a visit. So
// its meshes are drawn a few in each picture before that with a count of nought: three then makes everything, and draws nothing.
import type { BufferGeometry, Mesh, Object3D } from 'three'

/** As many as a picture has room for, and as much of their shapes: a village's first forty bring nine megabytes, 26 to 46 ms. */
const A_PICTURE = { meshes: 40, bytes: 3e6 }

/** what goes to the card for a shape */
const bytesOf = ({ attributes, index }: BufferGeometry): number =>
  [...Object.values(attributes), ...(index ? [index] : [])].reduce((sum, { array }) => sum + array.byteLength, 0)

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
  /** the shapes that are on the card: most are drawn by two meshes, or by many */
  const sent = new Set<BufferGeometry>()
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
      let meshes = 0
      let bytes = 0
      while (waiting.length > 0 && meshes < A_PICTURE.meshes) {
        const { geometry } = waiting[0]
        const more = geometry && !sent.has(geometry) ? bytesOf(geometry) : 0
        // One that is more than a picture's share has a picture to itself.
        if (meshes > 0 && bytes + more > A_PICTURE.bytes) break
        if (geometry) sent.add(geometry)
        waiting.shift()!.visible = true
        meshes += 1
        bytes += more
      }
      return meshes === 0
    },
    done: () => all.forEach((object) => Object.assign(object, { visible: true, count: 1 })),
  }
}
