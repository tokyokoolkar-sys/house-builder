// v55: the tree over every traced mesh (three-mesh-bvh's ClusteredBVH), built in pieces, so that no picture waits for all of it:
// on the 40-room house it took about 18 ms in one call, 14 of them the splitting done here.
import { ClusteredBVH } from 'three-mesh-bvh/src/webgpu/ClusteredBVH.js'
import { getBounds } from 'three-mesh-bvh/src/core/build/computeBoundsUtils.js'
import { partition } from 'three-mesh-bvh/src/core/build/sortUtils.js'
import { getOptimalSplit } from 'three-mesh-bvh/src/core/build/splitUtils.js'
import { BYTES_PER_NODE, DEFAULT_OPTIONS, IS_LEAFNODE_FLAG, UINT32_PER_NODE } from 'three-mesh-bvh/src/core/Constants.js'
import { getLongestEdgeIndex } from 'three-mesh-bvh/src/utils/ArrayBoxUtilities.js'

/** A node still to be written, and the node it is the right child of (none: the root, or a left child, which follows its parent). */
interface Waiting {
  offset: number
  count: number
  depth: number
  rightOf: number | null
}

interface TreeOptions {
  strategy: number
  maxDepth: number
  targetLeafSize: number
  _strictLeafSize: number
}

/**
 * `splitNode` below is a copy of three-mesh-bvh 0.10.1's (src/core/build/buildTree.js, pinned), changed only to keep what
 * is left to split in a list of its own instead of calling itself, so that it can stop after any node. The tree is the
 * library's, node for node (clusterTree.test.ts): look at both again when the library is updated. Its licence:
 *
 * MIT License
 *
 * Copyright (c) 2018 Garrett Johnson
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
export class ClusterTree extends ClusteredBVH {
  // Declared only: the library's constructor fills them, and a field made here would be emptied again after it.
  declare private wanted: TreeOptions
  declare private primitiveBounds: Float32Array & { offset?: number }
  private waiting: Waiting[]
  private readonly buffer: ArrayBuffer
  private readonly floats: Float32Array
  private readonly words: Uint32Array
  private readonly halves: Uint16Array
  private readonly nodeBounds = new Float32Array(6)
  private readonly centroidBounds = new Float32Array(6)
  private nodes = 0

  /** The clusters and their bounds, in one go: they are read from where the meshes stand now. The tree is then `split`. */
  constructor(root: unknown, options: Record<string, unknown>) {
    super(root, options)
    const { count } = this.getRootRanges()[0]
    this.buffer = new ArrayBuffer(BYTES_PER_NODE * Math.max(1, 2 * count - 1))
    this.floats = new Float32Array(this.buffer)
    this.words = new Uint32Array(this.buffer)
    this.halves = new Uint16Array(this.buffer)
    this.waiting = [{ offset: 0, count, depth: 0, rightOf: null }]
  }

  /** The library's own building, stopped at its first node. */
  override init(options: Record<string, unknown>) {
    this.wanted = { ...DEFAULT_OPTIONS, ...options } as unknown as TreeOptions
    super.init({ ...options, maxDepth: 0, verbose: false })
  }

  override computePrimitiveBounds(offset: number, count: number, target: Float32Array) {
    this.primitiveBounds = target
    return super.computePrimitiveBounds(offset, count, target)
  }

  /** Splits until `enough` says so, asked after every node. True once the tree is whole; it may not be read before. */
  split(enough: () => boolean = () => false): boolean {
    for (let next = this.waiting.pop(); next; next = this.waiting.pop()) {
      this.splitNode(next)
      if (this.waiting.length > 0 && enough()) return false
    }
    this._roots = [this.buffer.slice(0, this.nodes * BYTES_PER_NODE)]
    return true
  }

  private splitNode({ offset, count, depth, rightOf }: Waiting) {
    const { primitiveBounds, primitiveBuffer, primitiveBufferStride, nodeBounds, centroidBounds, words } = this
    const { strategy, maxDepth, targetLeafSize, _strictLeafSize } = this.wanted
    const index = this.nodes++
    const node = index * UINT32_PER_NODE
    if (rightOf !== null) words[rightOf * UINT32_PER_NODE + 6] = index - rightOf
    getBounds(primitiveBounds, offset, count, nodeBounds, centroidBounds)
    this.floats.set(nodeBounds, node)

    const leaf = () => {
      words[node + 6] = offset
      this.halves[node * 2 + 14] = count
      this.halves[node * 2 + 15] = IS_LEAFNODE_FLAG
    }
    // A leaf over the strict limit is split whatever the heuristic says.
    const mustSplit = count > _strictLeafSize
    if ((count <= targetLeafSize && !mustSplit) || depth >= maxDepth) return leaf()

    const split = getOptimalSplit(nodeBounds, centroidBounds, primitiveBounds, offset, count, strategy)
    let middle = split.axis === -1 ? -1 : partition(primitiveBuffer, primitiveBufferStride, primitiveBounds, offset, count, split)
    if (split.axis === -1 || middle === offset || middle === offset + count) {
      if (!mustSplit) return leaf()
      split.axis = Math.max(0, getLongestEdgeIndex(nodeBounds))
      middle = offset + Math.max(1, Math.floor(count / 2))
    }
    words[node + 7] = split.axis
    // The left child is taken next, as it must follow this node; the right one once all of the left is written.
    this.waiting.push({ offset: middle, count: offset + count - middle, depth: depth + 1, rightOf: index })
    this.waiting.push({ offset, count: middle - offset, depth: depth + 1, rightOf: null })
  }
}
