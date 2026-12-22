// The cut on one mesh (SPEC v10 Q17–Q19): the geometry it draws, carved by every cut shape whose bounds meet
// it, or as it is when none do (and then the cut library is never loaded). The cut runs in world space, where
// the cutters stand, and comes back in the mesh's own; a ray then meets the carved surface, so a click through
// a hole reaches what is behind it.
import { useEffect, useId, useMemo, useState } from 'react'
import { LineBasicMaterial, Matrix4, type Box3, type BufferGeometry } from 'three'
import { useShallow } from 'zustand/react/shallow'
import { COLOR_INVALID } from '../../../core/constants'
import { cutGeometryCached, solidInfo } from '../../../core/csg'
import type { Id } from '../../../core/types'
import { cuttersTouching, slabCutters, type Cutter } from './cutters'
import { forgetCut, needCutLibrary, noteCutWork, reportCut, useCutState } from './cutStore'
import { withoutGroup } from './solids'

/** the edge of a cut shape's ghost while its cut cannot be made (SPEC v10 Q19) */
export const CUT_FAILED_EDGE = new LineBasicMaterial({ color: COLOR_INVALID })

const NONE: readonly Cutter[] = []

/** The cutters whose bounds meet `box` (world space), re-rendering the caller only when that list changes; none for null. */
export function useCuttersTouching(box: Box3 | null): readonly Cutter[] {
  return useCutState(useShallow((s) => (box ? cuttersTouching(s.cutters, box) : NONE)))
}

export interface CutTargetOptions {
  /** the material group the faces a cutter opens take, by cutter (a wall: the side it enters from); 0 when left out */
  faceGroup?: (cutter: Cutter) => number
  /** a group that only closes the solid (a floor's underside), left out of what is drawn */
  hiddenGroup?: number
  /** what is drawn while nothing cuts it, when that is not the solid itself (a floor's flat sheet) */
  uncut?: BufferGeometry
  /**
   * Only cutters whose bounds reach from at or below the first height to at or above the second (world space):
   * a ceiling takes only the cuts that pass right through the slab over it (SPEC v14 rule 17).
   */
  spans?: readonly [number, number]
  /** v50: only the cuts that go on through the ceiling under a roof (SPEC v50 rule 13) */
  throughCeiling?: boolean
  /**
   * A slab: the level floor its top is read as, and that top, world heights. A cutter standing on the floor does
   * not cut it and one ending at the floor cuts it through (slabCutters).
   */
  floor?: { level: number; top: number }
}

interface Carved {
  /** in the mesh's own space; null when it is drawn uncut */
  geometry: BufferGeometry | null
  /** the cutters whose cut could not be made on it */
  failed: Id[]
}

/** whether manifold takes a cutter's solid, asked once per solid; a degenerate one fails alone, not its target's other cuts */
const usable = new WeakMap<BufferGeometry, boolean>()

function isUsable({ geometry }: Cutter): boolean {
  let ok = usable.get(geometry)
  if (ok === undefined) usable.set(geometry, (ok = !(solidInfo(geometry) instanceof Error)))
  return ok
}

function worldBox(geometry: BufferGeometry, world: Matrix4): Box3 {
  geometry.computeBoundingBox()
  return geometry.boundingBox!.clone().applyMatrix4(world)
}

/** The target cut by its cutters, timed against a drag's frame. */
function carve(key: string, geometry: BufferGeometry, world: Matrix4, cutters: readonly Cutter[], groups: readonly number[], hiddenGroup?: number): Carved {
  const started = performance.now()
  try {
    const good = cutters.filter(isUsable)
    const failed = cutters.filter((cutter) => !good.includes(cutter)).map((cutter) => cutter.id)
    if (!good.length) return { geometry: null, failed }
    const cutFaceGroups = good.map((cutter) => groups[cutters.indexOf(cutter)])
    const result = cutGeometryCached(key, geometry.clone().applyMatrix4(world), good.map((cutter) => cutter.geometry), { cutFaceGroups })
    // Manifold refused (a target that is no closed solid, or a failed boolean): drawn uncut, and every cut on it failed.
    if (result instanceof Error) return { geometry: null, failed: [...failed, ...good.map((cutter) => cutter.id)] }
    // The cache owns `result`; what the mesh draws is a copy of its own.
    const shown = hiddenGroup === undefined ? result.clone() : withoutGroup(result, hiddenGroup)
    return { geometry: shown.applyMatrix4(world.clone().invert()), failed }
  } finally {
    noteCutWork(performance.now() - started)
  }
}

/**
 * The geometry a mesh draws: `geometry` (a closed solid in the mesh's own space, which `world` places in the
 * house) less every cut shape overlapping it, or `options.uncut ?? geometry` while none does, while the library
 * loads, and when the cut fails. `targetKey` names the solid's content, so it must change whenever the solid
 * does (where it stands is added here); null for a mesh no cut applies to. While a drag is degraded a mesh keeps
 * what it shows, even one that is itself being dragged.
 */
export function useCutGeometry(targetKey: string | null, geometry: BufferGeometry, world: Matrix4, options: CutTargetOptions = {}): BufferGeometry {
  const { faceGroup, hiddenGroup, uncut = geometry, spans, throughCeiling = false, floor } = options
  // As text: callers make a new matrix every render.
  const live = { targetKey, geometry, place: JSON.stringify(world.elements) }
  // While degraded (SPEC v10 Q18) the cut goes on reading the solid as it last was, so a dragged one is not cut anew.
  const degraded = useCutState((s) => s.degraded)
  const [last, setLast] = useState(live)
  if (!degraded && (last.targetKey !== targetKey || last.geometry !== geometry || last.place !== live.place)) setLast(live)
  const { targetKey: key, geometry: solid, place } = degraded ? last : live
  const box = useMemo(() => (key === null ? null : worldBox(solid, new Matrix4().fromArray(JSON.parse(place)))), [key, solid, place])
  const touching = useCuttersTouching(box)
  const [low, high] = spans ?? [null, null]
  const [level, top] = floor ? [floor.level, floor.top] : [null, null]
  const cutters = useMemo(() => {
    if (throughCeiling) return touching.filter(({ shape }) => shape.through === 'ceiling')
    const spanning = low === null || high === null ? touching : touching.filter((cutter) => cutter.box.min.y <= low && cutter.box.max.y >= high)
    if (level === null || top === null) return spanning
    const kept = slabCutters(spanning, level, top)
    // The same list while nothing changed it, as the store's own.
    return kept.length === spanning.length && kept.every((cutter, i) => cutter === spanning[i]) ? spanning : kept
  }, [touching, low, high, throughCeiling, level, top])
  const ready = useCutState((s) => s.ready)
  const groups = cutters.map((cutter) => faceGroup?.(cutter) ?? 0).join(',')
  const wanted = cutters.length > 0

  useEffect(() => {
    if (wanted) needCutLibrary()
  }, [wanted])

  const carved = useMemo(() => {
    if (key === null || !cutters.length || !ready) return null
    const at = new Matrix4().fromArray(JSON.parse(place))
    const result = carve(`${key}@${place}`, solid, at, cutters, groups.split(',').map(Number), hiddenGroup)
    // v43 (SPEC v43 J2): where the runs the solid was laid by start again, for the fit check (the key names the solid).
    if (result.geometry && solid.userData.runBreaks) result.geometry.userData.runBreaks = solid.userData.runBreaks
    return result
  }, [key, solid, place, cutters, ready, groups, hiddenGroup])
  useEffect(() => () => carved?.geometry?.dispose(), [carved])

  // What could not be cut is told to the store once the cut is on screen, never while rendering.
  const token = useId()
  const failed = carved?.failed.join(' ') ?? ''
  useEffect(() => reportCut(token, failed ? failed.split(' ') : []), [token, failed])
  useEffect(() => () => forgetCut(token), [token])

  return carved?.geometry ?? uncut
}
