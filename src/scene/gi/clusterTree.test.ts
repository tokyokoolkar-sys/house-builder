// The tree over every traced mesh, built in pieces (clusterTree.ts), against the library's own, built in one call.
import { BoxGeometry, InstancedMesh, Matrix4, Mesh, SphereGeometry, type BufferGeometry, type Object3D } from 'three'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import { ClusteredBVH } from 'three-mesh-bvh/src/webgpu/ClusteredBVH.js'
import { describe, expect, it } from 'vitest'
import { ClusterTree } from './clusterTree'

/** The same numbers in the same order every time. */
function numbers(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

function placed<T extends Object3D>(object: T, x: number, y: number, z: number): T {
  object.position.set(x, y, z)
  object.updateMatrixWorld()
  return object
}

const optionsFor = (count: number) => {
  const built = new Map<BufferGeometry, MeshBVH>()
  return {
    strategy: SAH,
    // As GIBVH asks for it.
    primitiveLimit: count < 3 ? Infinity : 64,
    getBVH: (object: Object3D) => {
      const { geometry } = object as Mesh
      let bvh = built.get(geometry)
      if (!bvh) built.set(geometry, (bvh = new MeshBVH(geometry, { strategy: SAH, indirect: true })))
      return bvh
    },
  }
}

const scattered = (count: number, seed = 7) => {
  const next = numbers(seed)
  return Array.from({ length: count }, () => placed(new Mesh(new BoxGeometry(0.1 + next(), 0.1 + next(), 0.1 + next())), next() * 20, next() * 6, next() * 16))
}

const sets: Record<string, () => Object3D[]> = {
  'one mesh': () => scattered(1),
  'two meshes, each referenced whole': () => scattered(2),
  'a few, split at every centre': () => scattered(6),
  'many, split by bins': () => scattered(400),
  'meshes in one place, which no split parts': () => Array.from({ length: 5 }, () => placed(new Mesh(new BoxGeometry()), 1, 2, 3)),
  'large ones, taken apart into clusters': () => [...scattered(5), placed(new Mesh(new SphereGeometry(3, 60, 40)), 4, 1, 2)],
  'copies of one shape': () => {
    const next = numbers(3)
    const copies = new InstancedMesh(new BoxGeometry(), undefined, 50)
    for (let i = 0; i < 50; i++) copies.setMatrixAt(i, new Matrix4().makeTranslation(next() * 9, next(), next() * 9))
    return [...scattered(10), placed(copies, 1, 0, 0)]
  },
}

describe('the tree built in pieces', () => {
  for (const [name, make] of Object.entries(sets)) {
    it(`is the library's, node for node: ${name}`, () => {
      const meshes = make()
      const options = optionsFor(meshes.length)
      const whole = new ClusteredBVH(meshes, options)
      // Stopped after every single node, and never.
      for (const enough of [() => true, undefined]) {
        const tree = new ClusterTree(meshes, options)
        let pieces = 1
        while (!tree.split(enough)) pieces++
        const nodes = whole._roots[0].byteLength / 32
        expect(pieces).toBe(enough ? nodes : 1)
        expect(tree._roots.length).toBe(1)
        expect(new Uint32Array(tree._roots[0])).toEqual(new Uint32Array(whole._roots[0]))
        expect(tree.primitiveBuffer).toEqual(whole.primitiveBuffer)
      }
    })
  }

  it('keeps the bounds it began with when a mesh moves between two pieces', () => {
    const meshes = scattered(40)
    const options = optionsFor(meshes.length)
    const whole = new ClusteredBVH(meshes, options)
    const tree = new ClusterTree(meshes, options)
    tree.split(() => true)
    placed(meshes[3], 100, 100, 100)
    // Another tree meanwhile, in a frame of its own: the library keeps that frame's matrix for all trees together.
    new ClusterTree(placed(new Mesh(new BoxGeometry()), 50, 0, 0), optionsFor(1))
    while (!tree.split(() => true));
    expect(new Uint32Array(tree._roots[0])).toEqual(new Uint32Array(whole._roots[0]))
  })
})
