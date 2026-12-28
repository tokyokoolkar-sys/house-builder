// v55 (SPEC v55 rule 46): the railings and handrails drawn now, each with the edges of its parts, for a click that just misses
// one (nearMiss.ts). Each says so itself while it is mounted and can be picked.
import { useCallback, type RefCallback } from 'react'
import { Box3, BoxGeometry, EdgesGeometry, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry, type Group, type Object3D } from 'three'
import { whenIdle } from '../../core/whenIdle'
import { partMeshes, partsBox } from '../stairStyles/partGeometry'
import type { Part } from '../stairStyles/parts'
import { bundled, type Edges } from './nearEdges'

/** What is drawn of a railing, in its group's own frame. */
export interface NearShape {
  /** a box that all of its edges lie in, from the plan and the heights alone */
  box: () => Box3
  /** the two ends of each edge, six numbers: they take the shapes themselves, some milliseconds for a stair or a long fence */
  ends: () => Float32Array
}

/** Both are worked out once, when a pointer first asks or ahead of it, and go with the railing. */
interface Drawn {
  box: () => Box3
  /** asked for only where the pointer passes the box */
  edges: () => Edges
}

const drawn = new Map<Object3D, Drawn>()

/** so long no railing may have come or gone before the work ahead begins: a stair being pulled is drawn anew at every step */
const STILL_MS = 300
/** those whose edges no one has worked out yet */
const waiting = new Set<Drawn>()
let stop = () => {}

/** Works out the edges of what waits, one railing each time the page has nothing else to do, so that no pointer has to wait for them. */
function workAhead(): void {
  if (waiting.size === 0) return
  stop = whenIdle(() => {
    const [one] = waiting
    if (one) {
      one.box()
      one.edges()
    }
    workAhead()
  })
}

export const railingsDrawn = (): Iterable<[Object3D, Drawn]> => drawn

/** The railing or handrail this is a part of, or null. */
export function railingAround(object: Object3D): Object3D | null {
  for (let node: Object3D | null = object; node; node = node.parent) if (drawn.has(node)) return node
  return null
}

/** Makes the group a railing of this shape, which is to be memoised; null while it is not to be picked. */
export function useNearby(shape: NearShape | null): RefCallback<Group> {
  // A ref and not an effect: hidden and shown again, the group is another with the same edges.
  return useCallback(
    (group) => {
      if (!group || !shape) return
      let box: Box3 | null = null
      let edges: Edges | null = null
      const one: Drawn = {
        box: () => (box ??= shape.box()),
        edges: () => {
          waiting.delete(one)
          return (edges ??= bundled(shape.ends()))
        },
      }
      drawn.set(group, one)
      waiting.add(one)
      stop()
      const timer = setTimeout(workAhead, STILL_MS)
      stop = () => clearTimeout(timer)
      return () => {
        drawn.delete(group)
        waiting.delete(one)
      }
    },
    [shape],
  )
}

/** The two ends of every edge of a shape, once at each of the places. */
function edgesOf(geometry: BufferGeometry, places: readonly Matrix4[], out: number[]): void {
  const lines = new EdgesGeometry(geometry)
  const position = lines.getAttribute('position')
  const point = new Vector3()
  for (const place of places) for (let i = 0; i < position.count; i++) out.push(...point.fromBufferAttribute(position, i).applyMatrix4(place).toArray())
  lines.dispose()
}

const HERE = [new Matrix4()]

function partEnds(parts: readonly Part[]): Float32Array {
  const out: number[] = []
  for (const { geometry, at } of partMeshes(parts)) {
    edgesOf(geometry, at ?? HERE, out)
    geometry.dispose()
  }
  return new Float32Array(out)
}

/** A style's parts. */
export const nearParts = (parts: readonly Part[]): NearShape => ({ box: () => partsBox(parts), ends: () => partEnds(parts) })

/** A box round its middle, turned about y, or however `turn` says. */
export interface EndBox {
  at: readonly [number, number, number]
  size: readonly [number, number, number]
  yaw?: number
  turn?: Quaternion
}

const ONE = new Vector3(1, 1, 1)
const CUBE = new BoxGeometry(1, 1, 1)
const [LEAST, MOST] = [new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5)]
/** the ends are kept in fewer digits than the box */
const ROUNDING = 1e-4

/** What puts CUBE where the box is. */
const placeOf = ({ at, size, yaw = 0, turn }: EndBox) => new Matrix4().compose(new Vector3(...at), turn ?? new Quaternion().setFromEuler(new Euler(0, yaw, 0)), ONE).scale(new Vector3(...size))

/** Plain boxes. */
export const nearBoxes = (boxes: () => readonly EndBox[]): NearShape => ({
  box: () => {
    const all = new Box3()
    const one = new Box3()
    for (const box of boxes()) {
      if (box.turn) {
        all.union(one.set(LEAST, MOST).applyMatrix4(placeOf(box)))
        continue
      }
      // Without a matrix: a fence round the lot has hundreds of bars.
      const { at, size, yaw = 0 } = box
      const [c, s] = [Math.abs(Math.cos(yaw)) / 2, Math.abs(Math.sin(yaw)) / 2]
      const [x, y, z] = [c * size[0] + s * size[2], size[1] / 2, s * size[0] + c * size[2]]
      one.min.set(at[0] - x, at[1] - y, at[2] - z)
      one.max.set(at[0] + x, at[1] + y, at[2] + z)
      all.union(one)
    }
    return all.expandByScalar(ROUNDING)
  },
  ends: () => {
    const out: number[] = []
    edgesOf(CUBE, boxes().map(placeOf), out)
    return new Float32Array(out)
  },
})
