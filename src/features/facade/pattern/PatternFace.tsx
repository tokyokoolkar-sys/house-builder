// v36 (SPEC v36 rules 7 and 8): one face of a pattern drawn. Its copies are laid out by placeCopies; each (part, sheet)
// is one instanced mesh, every copy an instance with its own matrix and colour (the part's colour shaded by the copy).
// A clipped copy is drawn cut (cutCopies), worked out after the frame, in an effect: until its pieces are ready it is
// not drawn at all, so no uncut copy ever crosses an opening or the face's edge. The layer's outer boxes are what rays
// hit (Measure, picking and the brush), whichever mesh they come through. Shared by the wall facade layer
// (PatternLayer) and the freestanding screen.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Color, InstancedMesh, Matrix4, type BufferGeometry } from 'three'
import type { Look } from '../../../core/look'
import { loadManifold } from '../../../core/csg'
import type { CellPart, FacadeCell, FacadePattern } from '../../../core/types'
import { clipRegion, cutPiece, cutPlan, mergePieces, type ClipRegion } from './cutCopies'
import type { FaceRect } from './drivers'
import { outerBoxes } from './outerBoxes'
import { copyMatrix, partGeometry, partMatrix } from './partGeometry'
import { batchesOf, boxRaycast, copiesUnder, fillBatch, sheetName, type Batch } from './patternDraw'
import { patternMaterial, shadedColor, sheetOf, type Sheet } from './patternMaterials'
import { placeCopies, type Copy } from './placeCopies'

const noRaycast = () => null

export interface PatternFaceProps {
  pattern: FacadePattern
  /** the face's size, metres: along from its start, up from its bottom */
  length: number
  height: number
  /** the openings on the face, their own outlines (the clear space round them is added by the layout) */
  openings: FaceRect[]
  /** face-local → the parent's space: x along, y up, z out of the face (a face drawn from its wall's start may mirror) */
  frame: Matrix4
  look: Look
  /** names this face's meshes, `${keyPrefix}:…` */
  keyPrefix: string
  /** metres from the face to the cells' back */
  gap?: number
  /** face-local height nothing is drawn above (a cut wall's stub): a copy reaching past it is left out */
  top?: number
  /** rays hit the layer's outer boxes when on; the meshes carry `userData` (pick tags) either way */
  hit?: { on: boolean; userData?: Record<string, unknown> }
}

interface MeshProps {
  name: string
  raycast: InstancedMesh['raycast']
  userData?: Record<string, unknown>
}

/** One batch as one instanced mesh, keyed by its count (an instanced mesh's count cannot change in place). */
function BatchMesh({ batch, gap, look, mesh }: { batch: Batch; gap: number; look: Look; mesh: MeshProps }) {
  const ref = useRef<InstancedMesh>(null)
  const geometry = partGeometry(batch.part)
  const { kind } = batch.part.material
  const material = useMemo(() => patternMaterial({ kind, color: '#ffffff' }, look, { sheet: batch.sheet }), [kind, look, batch.sheet])
  useLayoutEffect(() => {
    if (ref.current) fillBatch(ref.current, batch, gap)
  }, [batch, gap])
  const glass = kind === 'glass'
  return (
    <instancedMesh
      key={batch.copies.length}
      ref={ref}
      args={[geometry, material, batch.copies.length]}
      castShadow={!glass}
      receiveShadow
      name={mesh.name}
      raycast={mesh.raycast}
      userData={mesh.userData}
    />
  )
}

/** One part's cut copies, merged, each piece in its copy's colour. */
interface CutDraw {
  index: number
  part: CellPart
  sheet: Sheet | null
  geometry: BufferGeometry
}

/** Hands the frame back every this many milliseconds while the cut copies are worked out. */
const SLICE_MS = 8
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Works out every cut copy's pieces off the frame path, part by part; null while not ready. */
async function cutDraws(cell: FacadeCell, cut: readonly Copy[], region: ClipRegion, gap: number, stopped: () => boolean): Promise<CutDraw[] | null> {
  await loadManifold()
  const draws: CutDraw[] = []
  let slice = performance.now()
  const matrix = new Matrix4()
  const color = new Color()
  for (const [index, part] of cell.parts.entries()) {
    const placed = partMatrix(part)
    const bySheet = new Map<string, { sheet: Sheet | null; pieces: { piece: BufferGeometry; color: [number, number, number] }[] }>()
    for (const copy of cut) {
      if (performance.now() - slice > SLICE_MS) {
        await nextTask()
        if (stopped()) return null
        slice = performance.now()
      }
      const piece = cutPiece(part, copyMatrix(copy, gap, matrix).multiply(placed), region)
      if (!piece) continue
      const sheet = sheetOf(part, copy.open)
      const name = sheetName(sheet)
      const entry = bySheet.get(name) ?? { sheet, pieces: [] }
      shadedColor(part.material.color, copy.shade, color)
      entry.pieces.push({ piece, color: [color.r, color.g, color.b] })
      bySheet.set(name, entry)
    }
    for (const { sheet, pieces } of bySheet.values()) {
      const geometry = mergePieces(pieces)
      if (geometry) draws.push({ index, part, sheet, geometry })
    }
  }
  return draws
}

function CutMesh({ draw, look, mesh }: { draw: CutDraw; look: Look; mesh: MeshProps }) {
  const { kind } = draw.part.material
  const material = useMemo(() => patternMaterial({ kind, color: '#ffffff' }, look, { sheet: draw.sheet, vertexColors: true }), [kind, look, draw.sheet])
  return <mesh geometry={draw.geometry} material={material} castShadow={kind !== 'glass'} receiveShadow name={mesh.name} raycast={mesh.raycast} userData={mesh.userData} />
}

/** A pattern on one face (SPEC v36 rule 7). */
export function PatternFace({ pattern, length, height, openings, frame, look, keyPrefix, gap = 0, top, hit }: PatternFaceProps) {
  // Every commit clones the doc, so the layout is kept by value.
  const key = JSON.stringify([pattern, length, height, openings, gap, top])
  const layout = useMemo(() => {
    const face = { length, height, openings }
    const copies = copiesUnder(pattern.cell, placeCopies(pattern, face), top)
    return { copies, batches: batchesOf(pattern.cell, copies), cut: cutPlan(copies).cut, region: clipRegion(pattern, face, top), boxes: outerBoxes(pattern, face, copies, gap) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` holds every input by value
  }, [key])
  const [cut, setCut] = useState<{ key: string; draws: CutDraw[] } | null>(null)
  useEffect(() => {
    let stopped = false
    if (layout.cut.length === 0) return
    void cutDraws(pattern.cell, layout.cut, layout.region, gap, () => stopped).then((draws) => {
      if (!stopped && draws) setCut({ key, draws })
    })
    return () => void (stopped = true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the layout is made from `key`
  }, [layout])
  useEffect(() => () => cut?.draws.forEach(({ geometry }) => geometry.dispose()), [cut])
  const raycast = useMemo(() => (hit?.on ? boxRaycast(layout.boxes) : noRaycast), [hit?.on, layout.boxes])
  const mesh = (name: string): MeshProps => ({ name: `${keyPrefix}:${name}`, raycast, userData: hit?.userData })
  // Pieces cut for an older layout are not drawn: they may cross where an opening is now.
  const draws = cut?.key === key ? cut.draws : []
  return (
    <group matrix={frame} matrixAutoUpdate={false}>
      {layout.batches.map((batch) => (
        <BatchMesh key={`${batch.index}:${sheetName(batch.sheet)}`} batch={batch} gap={gap} look={look} mesh={mesh(`part${batch.index}`)} />
      ))}
      {draws.map((draw) => (
        <CutMesh key={`cut:${draw.index}:${sheetName(draw.sheet)}`} draw={draw} look={look} mesh={mesh(`cut${draw.index}`)} />
      ))}
    </group>
  )
}
