// v55 (SPEC v55 rule 46): the railings and handrails drawn now, each with the edges of its parts, for a click that just misses
// one (nearMiss.ts). Each says so itself while it is mounted and can be picked.
import { useCallback, type RefCallback } from 'react'
import { BoxGeometry, EdgesGeometry, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry, type Group, type Object3D } from 'three'
import { partMeshes } from '../stairStyles/partGeometry'
import type { Part } from '../stairStyles/parts'
import { bundled, type Edges } from './nearEdges'

interface Drawn {
  /** worked out when a pointer first asks, and kept: a stair being pulled is drawn anew at every step and never asked */
  edges: () => Edges
}

const drawn = new Map<Object3D, Drawn>()

export const railingsDrawn = (): Iterable<[Object3D, Drawn]> => drawn

/** The railing or handrail this is a part of, or null. */
export function railingAround(object: Object3D): Object3D | null {
  for (let node: Object3D | null = object; node; node = node.parent) if (drawn.has(node)) return node
  return null
}

/** Makes the group a railing whose parts have these edges, in the group's own frame; null while it is not to be picked. */
export function useNearby(ends: (() => Float32Array) | null): RefCallback<Group> {
  // A ref and not an effect: hidden and shown again, the group is another with the same edges.
  return useCallback(
    (group) => {
      if (!group || !ends) return
      let edges: Edges | null = null
      drawn.set(group, { edges: () => (edges ??= bundled(ends())) })
      return () => void drawn.delete(group)
    },
    [ends],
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

/** The edges of a style's parts. */
export function partEnds(parts: readonly Part[]): Float32Array {
  const out: number[] = []
  for (const { geometry, at } of partMeshes(parts)) {
    edgesOf(geometry, at ?? HERE, out)
    geometry.dispose()
  }
  return new Float32Array(out)
}

/** A box round its middle, turned about y, or however `turn` says. */
export interface EndBox {
  at: readonly [number, number, number]
  size: readonly [number, number, number]
  yaw?: number
  turn?: Quaternion
}

const ONE = new Vector3(1, 1, 1)
const CUBE = new BoxGeometry(1, 1, 1)

/** The edges of plain boxes. */
export function boxEnds(boxes: readonly EndBox[]): Float32Array {
  const out: number[] = []
  const places = boxes.map(({ at, size, yaw = 0, turn }) => new Matrix4().compose(new Vector3(...at), turn ?? new Quaternion().setFromEuler(new Euler(0, yaw, 0)), ONE).scale(new Vector3(...size)))
  edgesOf(CUBE, places, out)
  return new Float32Array(out)
}
