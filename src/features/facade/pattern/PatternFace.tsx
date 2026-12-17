// v36 (SPEC v36 rules 7 and 8): one face of a pattern drawn. Its copies are laid out by placeCopies and judged by
// where their parts reach (drawnCopies); each (part, sheet) is one instanced mesh, every whole copy an instance with
// its own matrix and colour (the part's colour shaded by the copy). A clipped copy is drawn cut (cutCopies): at once
// when every piece is kept, otherwise worked out after the frame while the face's previous cut pieces stay drawn. A
// clipped copy is never in an instanced mesh, so no uncut copy crosses an opening or the face's edge. The layer's outer
// boxes are what rays hit (Measure, picking and the brush), whichever mesh they come through. Shared by the wall facade
// layer (PatternLayer) and the freestanding screen.
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Color, InstancedMesh, Matrix4, type BufferGeometry, type Material } from 'three'
import type { Look } from '../../../core/look'
import { loadManifold } from '../../../core/csg'
import type { CellPart, FacadeCell, FacadePattern } from '../../../core/types'
import { cachedPiece, clipRegion, cutPiece, cutPlan, mergePieces, type ClipRegion } from './cutCopies'
import type { FaceRect, PatternFace as PatternFaceShape } from './drivers'
import { outerBoxes } from './outerBoxes'
import { copyMatrix, holdPartGeometry, partGeometry, partMatrix } from './partGeometry'
import type { FaceBend } from './faceBend'
import { batchesOf, bentBoxes, boxRaycast, copyPlace, drawnCopies, fillBatch, sheetName, type Batch } from './patternDraw'
import { followBase, holdPatternMaterial, patternMaterial, shadedColor, sheetOf, type Sheet } from './patternMaterials'
import { placeCopies, type Copy } from './placeCopies'
import { windowed, type FaceWindow, type WindowDraw } from './windowLayout'

const noRaycast = () => null

export interface PatternFaceProps {
  pattern: FacadePattern
  /** the face's size, metres: along from its start, up from its bottom */
  length: number
  height: number
  /** v38 (SPEC v38 rule 13): face metres where the face starts (a wrap's may be below 0); 0 when left out */
  start?: number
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
  /**
   * v36 (SPEC v36 rule 14): draw only this stretch of the face, face metres along (a screen's segment). The layout is
   * the whole face's; copies wholly outside the window are left out and copies crossing its edge are cut there, as at
   * the face's own edges. The frame still maps face metres, so a segment's frame is shifted back by `x0`.
   */
  window?: FaceWindow
  /**
   * v36 E2 review: the face is seen from both sides (a screen, no wall behind it): its outer boxes hold the copies
   * pushed back behind the face as well as out of it. A wall's layer leaves it off: its cells pushed back go into the wall.
   */
  twoSided?: boolean
  /**
   * v36 E2 review: this window's copies as the whole face's one layout judged them (windowedLayout), so a face in
   * windows is laid out once and its cut copies are capped over the whole face. Without it the face lays itself out.
   */
  drawn?: WindowDraw
  /**
   * v38 (SPEC v38 rule 1): the face stands on a line that turns: each copy is placed by the bend at its centre, under
   * `frame`. Without it the face is flat (one frame).
   */
  bend?: FaceBend
}

interface MeshProps {
  name: string
  raycast: InstancedMesh['raycast']
  userData?: Record<string, unknown>
}

/** Holds a mesh's kept geometry and material while it is mounted, and keeps a material variant up with its shared one. */
function useWorn(material: Material, geometry?: BufferGeometry): void {
  useEffect(() => (geometry ? holdPartGeometry(geometry) : undefined), [geometry])
  useEffect(() => holdPatternMaterial(material), [material])
  useFrame(() => followBase(material))
}

/**
 * One batch as one instanced mesh, keyed by its count (an instanced mesh's count cannot change in place). Its geometry
 * and material are props, not constructor arguments, so a new material (a look change) is swapped in on the same mesh;
 * every new mesh, batch or material is filled again all the same.
 */
function BatchMesh({ batch, gap, bend, look, mesh }: { batch: Batch; gap: number; bend?: FaceBend; look: Look; mesh: MeshProps }) {
  const ref = useRef<InstancedMesh>(null)
  const geometry = partGeometry(batch.part)
  const { kind } = batch.part.material
  const material = useMemo(() => patternMaterial({ kind, color: '#ffffff' }, look, { sheet: batch.sheet }), [kind, look, batch.sheet])
  useWorn(material, geometry)
  const count = batch.copies.length
  useLayoutEffect(() => {
    if (ref.current) fillBatch(ref.current, batch, gap, bend)
  }, [batch, gap, bend, count, geometry, material])
  const glass = kind === 'glass'
  return (
    <instancedMesh
      key={count}
      ref={ref}
      args={[undefined, undefined, count]}
      geometry={geometry}
      material={material}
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
/** The most kept pieces merged while rendering; a larger kept layout is merged in slices, the old draws shown meanwhile. */
const KEPT_NOW_MAX = 500
/** manifold failing to load is said once a page. */
let warnedLoad = false
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * Every cut copy's pieces, part by part, merged per part and sheet; a step between pieces. Kept pieces only when
 * `keptOnly` (null at the first one not kept), else cut with manifold (loaded) when need be.
 */
function* drawSteps(cell: FacadeCell, cut: readonly Copy[], region: ClipRegion, gap: number, keptOnly: boolean, bend?: FaceBend): Generator<void, CutDraw[] | null> {
  const draws: CutDraw[] = []
  const matrix = new Matrix4()
  const color = new Color()
  for (const [index, part] of cell.parts.entries()) {
    const placed = partMatrix(part)
    const bySheet = new Map<string, { sheet: Sheet | null; pieces: { piece: BufferGeometry; color: [number, number, number]; place?: Matrix4 }[] }>()
    for (const copy of cut) {
      yield
      copyMatrix(copy, gap, matrix).multiply(placed)
      const piece = keptOnly ? cachedPiece(part, matrix, region) : cutPiece(part, matrix, region)
      if (piece === undefined) return null
      if (!piece) continue
      const sheet = sheetOf(part, copy.open)
      const name = sheetName(sheet)
      const entry = bySheet.get(name) ?? { sheet, pieces: [] }
      shadedColor(part.material.color, copy.shade, color)
      entry.pieces.push({ piece, color: [color.r, color.g, color.b], place: bend && copyPlace(bend, cell, copy) })
      bySheet.set(name, entry)
    }
    for (const { sheet, pieces } of bySheet.values()) {
      const geometry = mergePieces(pieces)
      if (geometry) draws.push({ index, part, sheet, geometry })
    }
  }
  return draws
}

/** The cut copies' draws now, when every piece is kept and they are few enough to merge at once; null otherwise. */
function keptDraws(cell: FacadeCell, cut: readonly Copy[], region: ClipRegion, gap: number, bend?: FaceBend): CutDraw[] | null {
  if (cut.length * cell.parts.length > KEPT_NOW_MAX) return null
  const steps = drawSteps(cell, cut, region, gap, true, bend)
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
  }
}

/** Works out every cut copy's pieces off the frame path, handing the frame back every SLICE_MS; null when stopped. */
async function cutDraws(cell: FacadeCell, cut: readonly Copy[], region: ClipRegion, gap: number, stopped: () => boolean, bend?: FaceBend): Promise<CutDraw[] | null> {
  await loadManifold()
  if (stopped()) return null
  const steps = drawSteps(cell, cut, region, gap, false, bend)
  let slice = performance.now()
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
    if (performance.now() - slice > SLICE_MS) {
      await nextTask()
      if (stopped()) return null
      slice = performance.now()
    }
  }
}

const disposeDraws = (draws: readonly CutDraw[] | null) => draws?.forEach(({ geometry }) => geometry.dispose())

/**
 * The draws a face last merged while rendering, by its state setter (the same function in every render of one face,
 * committed or not, so this is the face's own slot without a ref read in render). When the next adjust finds them
 * not the ones committed, the render that made them was thrown away: they are disposed.
 */
const mergedBy = new WeakMap<object, CutDraw[]>()

function CutMesh({ draw, look, mesh }: { draw: CutDraw; look: Look; mesh: MeshProps }) {
  const { kind } = draw.part.material
  const material = useMemo(() => patternMaterial({ kind, color: '#ffffff' }, look, { sheet: draw.sheet, vertexColors: true }), [kind, look, draw.sheet])
  useWorn(material)
  return <mesh geometry={draw.geometry} material={material} castShadow={kind !== 'glass'} receiveShadow name={mesh.name} raycast={mesh.raycast} userData={mesh.userData} />
}

/** A pattern on one face (SPEC v36 rule 7). */
export function PatternFace({ pattern, length, height, start, openings, frame, look, keyPrefix, gap = 0, top, hit, window, twoSided = false, drawn, bend }: PatternFaceProps) {
  // Every commit clones the doc, so the layout is kept by value (v38: and the bend, by its key).
  const key = JSON.stringify([pattern, length, height, start ?? 0, openings, gap, top, window, twoSided, bend?.key ?? null])
  const layout = useMemo(() => {
    const face: PatternFaceShape = { length, height, openings, start }
    const judged = window ? windowed(pattern, face, window) : pattern
    const copies = drawn ? drawn.copies : drawnCopies(judged, face, placeCopies(pattern, face), top)
    const boxes = outerBoxes(judged, face, copies, gap, twoSided)
    return { copies, batches: batchesOf(pattern.cell, copies), cut: drawn ? drawn.cut : cutPlan(copies).cut, region: clipRegion(judged, face, top), boxes: bend ? bentBoxes(boxes, bend) : boxes, bend }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` holds every input by value, `drawn` is kept by its maker
  }, [key, drawn])
  // The cut copies drawn: this layout's, or until they are ready the previous layout's (an edit never blanks them).
  // A new layout whose pieces are all kept (an undo, a look's return, a face drawn again) is drawn cut at once: its
  // draws are set while rendering, as React adjusts state to a prop's change.
  const [cut, setCut] = useState<{ layout: typeof layout | null; draws: CutDraw[] | null; ready: boolean }>({ layout: null, draws: null, ready: true })
  if (cut.layout !== layout) {
    // Draws merged by a render React threw away are disposed here, by the next adjust (see mergedBy).
    const left = mergedBy.get(setCut)
    if (left && left !== cut.draws) disposeDraws(left)
    const kept = layout.cut.length === 0 ? null : keptDraws(pattern.cell, layout.cut, layout.region, gap, layout.bend)
    if (kept) mergedBy.set(setCut, kept)
    else mergedBy.delete(setCut)
    setCut({ layout, draws: layout.cut.length === 0 ? null : (kept ?? cut.draws), ready: layout.cut.length === 0 || kept !== null })
  }
  const pending = !cut.ready
  useEffect(() => {
    if (!pending) return
    let stopped = false
    cutDraws(pattern.cell, layout.cut, layout.region, gap, () => stopped, layout.bend).then(
      (draws) => {
        if (!stopped && draws) setCut({ layout, draws, ready: true })
      },
      (error: unknown) => {
        // manifold did not load (offline, say): no cut copies rather than the old layout's, and no retry until an edit.
        if (!warnedLoad) {
          warnedLoad = true
          console.warn('Pattern facades: the cut copies are not drawn, the cutting library did not load.', error)
        }
        if (!stopped) setCut({ layout, draws: null, ready: true })
      },
    )
    return () => void (stopped = true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the layout is made from `key`
  }, [layout, pending])
  useEffect(() => () => disposeDraws(cut.draws), [cut.draws])
  const raycast = useMemo(() => (hit?.on ? boxRaycast(layout.boxes) : noRaycast), [hit?.on, layout.boxes])
  const mesh = (name: string): MeshProps => ({ name: `${keyPrefix}:${name}`, raycast, userData: hit?.userData })
  const draws = cut.draws ?? []
  return (
    <group matrix={frame} matrixAutoUpdate={false}>
      {layout.batches.map((batch) => (
        <BatchMesh key={`${batch.index}:${sheetName(batch.sheet)}`} batch={batch} gap={gap} bend={layout.bend} look={look} mesh={mesh(`part${batch.index}`)} />
      ))}
      {draws.map((draw) => (
        <CutMesh key={`cut:${draw.index}:${sheetName(draw.sheet)}`} draw={draw} look={look} mesh={mesh(`cut${draw.index}`)} />
      ))}
    </group>
  )
}
