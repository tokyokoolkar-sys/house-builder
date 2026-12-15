// Types for the parts of three-mesh-bvh 0.10.1 (pinned) that ddgiSystem's GIBVH uses to pack its BVH in slices. The
// library ships no declarations for these files; only what GIBVH calls is declared, loosely.
declare module 'three-mesh-bvh/src/webgpu/ClusteredBVH.js' {
  export class ClusteredBVH {
    constructor(root: unknown, options: Record<string, unknown>)
    objects: unknown[]
    matrixWorld: import('three').Matrix4
    primitiveBuffer: Uint32Array
    primitiveBufferStride: number
    _roots: ArrayBuffer[]
    getObjectId(compositeId: number): number
    getInstanceId(compositeId: number): number
    getBVHRootIndex(compositeNodeId: number): number
    getBVHNodeIndex(compositeNodeId: number): number
  }
}

declare module 'three-mesh-bvh/src/webgpu/utils/packBVHBufferUtils.js' {
  export const GPU_BYTES_PER_NODE: number
  export function appendBVHData(bvh: unknown, primitiveInfo: unknown, nodeWriteOffset: number, target: ArrayBuffer): void
  export function getSubtreeNodeCount(root: ArrayBuffer, nodeIndex: number): number
  export function getMaxNodeDepth(root: ArrayBuffer, start?: number): number
  export function appendBVHSubtree(
    root: ArrayBuffer,
    subtreeStart: number,
    subtreeSize: number,
    geometryOffset: number,
    nodeWriteOffset: number,
    target: ArrayBuffer,
  ): void
  export function appendIndexData(bvh: unknown, range: unknown, valueOffset: number, writeOffset: number, target: Uint32Array): void
  export function getAttributeLayout(attributes: Record<string, string>): {
    members: { name: string; structType: string }[]
    stride: number
  }
  export function appendGeometryData(bvh: unknown, range: unknown, writeOffset: number, target: Float32Array, layout: unknown, bvhData: unknown): void
  export function packOct16(v: { x: number; y: number; z: number; w: number }): number
}

declare module 'three-mesh-bvh/src/webgpu/shapecastFns/getShapecastFn.js' {
  export function getShapecastFn(bvhData: unknown, options: Record<string, unknown>): unknown
}

declare module 'three-mesh-bvh/src/webgpu/shapecastFns/getRaycastFirstHitFn.js' {
  export function getRaycastFirstHitFn(bvhData: unknown): unknown
}

declare module 'three-mesh-bvh/src/webgpu/shapecastFns/rayShapecastUtils.js' {
  export const rayBoundsDistance: unknown
}

declare module 'three-mesh-bvh/src/webgpu/shapecastFns/getVertexFn.js' {
  export function getVertexFn(bvhData: unknown, layout: unknown): unknown
  export function getVertexPositionFn(bvhData: unknown, layout: unknown): unknown
}

declare module 'three-mesh-bvh/src/webgpu/shapecastFns/getSampleTrianglePointFn.js' {
  export function getSampleTrianglePointFn(bvhData: unknown): unknown
}

declare module 'three-mesh-bvh/src/core/Constants.js' {
  export const BYTES_PER_NODE: number
  export const UINT32_PER_NODE: number
  export const NOT_INTERSECTED: number
  export const STOP_TRAVERSAL: number
}
