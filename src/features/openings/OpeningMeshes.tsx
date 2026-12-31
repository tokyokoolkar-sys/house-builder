// Every opening in the house, with its pointer handling and its drag.
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef } from 'react'
import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three'
import { COLOR_INVALID } from '../../core/constants'
import { bottomOf, useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { GlassUnit, HouseDoc, Id, Opening, ToolId, TrimFinish, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { useLook, type Look as DrawnLook } from '../../core/look'
import { arcOf, bendsWithWall, openingPlacement } from '../walls'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { siteGlass } from '../glass/glassMaterial'
import { glassOfItem } from '../glass/glassModel'
import { glassUVs } from '../glass/uv'
import { paneCount, paneOpacity } from '../glass/glassUnit'
import { bentOpeningParts, type BentPart } from './bentOpening'
import { bentGeometry, mergedBentGeometry, mergedGeometry, partGeometry, partPosition } from './bentGeometry'
import { METALS } from './handles'
import { openingSite, type OpeningPart, type PartMaterial, type Slides } from './openingModel'
import { slidesIn } from './openingLook'
import { drawnParts } from './slidingDoor'
import { cornerCuts, type CornerCut } from './corner'
import { openingLine, wallLine, type Line } from './runLine'
import { useOpeningGhost } from './ghostStore'
import { isResized, useResizePreview } from './resizeStore'
import { isDragging, moveProblem, releasePlace } from './drag'
import { alongRunAt, alongUnderRay, runOf, snapAlongRun, wallAt } from './alongRun'
import { standingProblems } from './stand'
import { centreHeight, hiddenByCut, labelOf } from './placement'
import { useOpeningCut, useOpeningClip } from './openingCut'
import {
  hoverOpeningAt,
  openingBlocksPointer,
  openingClickAction,
  openingMoveAction,
  placeOpeningAt,
} from './placeOpening'
import { pickData } from '../../core/pick'
import { UNTRACED } from '../../scene/gi/giSource'
import { ownedUnit, unitUserData } from '../../scene/gi/glass/unitData'
import { useIsHidden } from '../../core/visibility'
import { clickSlop, fingerCancelled } from '../../core/pointer'
import { sameValue } from '../../core/sameValue'

const INVALID_GLOW = 0.45
const GLASS_OPACITY = 0.35
// Drawn only, never picked: an opening on a level below the active one takes no pointer events.
const noRaycast = () => null

/** the parts that take no finish */
type FixedPart = 'brass' | 'steel' | 'glass' | 'spacer'

/** the handles' brass, a sliding door's steel, and the glass: the parts that take no finish; v34: a glass unit's spacer, a flat dark grey */
const FIXED: Record<FixedPart, { color: string; roughness: number; metalness: number }> = {
  // Less of a mirror than the steel: a door stands over grass, which turns a shiny brass olive.
  brass: { color: METALS.brass, roughness: 0.38, metalness: 0.45 },
  steel: { color: METALS.steel, roughness: 0.35, metalness: 0.65 },
  glass: { color: '#cfe6ef', roughness: 0.85, metalness: 0 },
  spacer: { color: '#3a3d41', roughness: 0.85, metalness: 0 },
}
/** v57: the parts of these materials are drawn as one mesh each, an opening's frame, leaf, handles and steel */
const SOLID: readonly PartMaterial[] = ['frame', 'leaf', 'brass', 'steel']
/** v34 (SPEC v34 rule 5): in the New look the spacer is slightly metallic */
const NEW_SPACER = { roughness: 0.45, metalness: 0.4 }

/** 'invalid' is a selected opening that stands higher than it may (limit.ts). */
type Look = 'plain' | 'invalid'

/**
 * One material per fixed part and look, shared by every opening. v34: glass in a unit of several panes blends each to
 * one pane's opacity (SPEC v34 rule 7); `shiny` is the New look's spacer.
 */
const cache = new Map<string, MeshStandardMaterial>()
function fixedMaterial(part: FixedPart, look: Look, panes = 1, shiny = false): MeshStandardMaterial {
  const key = `${part}:${look}${panes > 1 ? `:${panes}` : ''}${shiny ? ':new' : ''}`
  let material = cache.get(key)
  if (!material) {
    const glass = part === 'glass'
    material = new MeshStandardMaterial({
      ...FIXED[part],
      ...(shiny ? NEW_SPACER : {}),
      color: look === 'invalid' ? COLOR_INVALID : FIXED[part].color,
      emissive: look === 'plain' ? '#000000' : COLOR_INVALID,
      emissiveIntensity: look === 'plain' ? 0 : INVALID_GLOW,
      transparent: glass,
      opacity: glass ? paneOpacity(GLASS_OPACITY, panes) : 1,
      // Glass must not hide what lies behind it from the transparent sort.
      depthWrite: !glass,
    })
    cache.set(key, material)
  }
  return material
}

/** v5's steel window frames: shinier than the columns' and stairs' steel. */
const OPENING_METAL = [0.4, 0.6] as const

/** A frame or leaf in the opening's own finish, red when invalid. */
const trimMaterial = (finish: TrimFinish, look: Look) =>
  surfaceMaterial('trim', finish, {
    glow: look === 'invalid' ? COLOR_INVALID : undefined,
    tint: look === 'invalid' ? COLOR_INVALID : undefined,
    surface: finish.kind === 'metal' ? OPENING_METAL : undefined,
  })

/**
 * What an opening's part is drawn in: the opening's frame or leaf finish, else the fixed brass or glass. v21: in the New
 * look (`drawn`) a plain opening's glass is its own glass's material (SPEC v21 rules R1, R2); a red one keeps Classic's.
 * v34: the panes of the glass `unit` drawn (SPEC v34 rule 7), and its spacers.
 */
function partMaterial(part: Pick<OpeningPart, 'material'>, opening: Pick<Opening, 'frame' | 'leaf' | 'glass'>, look: Look, drawn: DrawnLook, unit?: GlassUnit) {
  if (part.material === 'frame') return trimMaterial(opening.frame, look)
  if (part.material === 'leaf') return trimMaterial(opening.leaf, look)
  if (part.material === 'glass') return siteGlass(fixedMaterial('glass', look, paneCount(unit)), glassOfItem(opening), drawn, look === 'plain', unit)
  if (part.material === 'spacer') return fixedMaterial('spacer', look, 1, drawn === 'new' && look === 'plain')
  return fixedMaterial(part.material, look)
}

/**
 * The brush's name for a box: the frame or the door; glass takes no finish. v34: a spacer is left out of the bounced light's rays, as the
 * glass it stands between is (SPEC v34 rule 11, giSource's UNTRACED). v57: the handles and the rails and bars are left out too, as small
 * things the light leaves out. v56: none is a name of its own, not undefined, which R3F passes over: the handle of a door made of a
 * window kept the name of the frame it had been.
 */
const brushPart = ({ material }: Pick<OpeningPart, 'material'>) =>
  material === 'frame' ? pickData({ part: 'frame' }) : material === 'leaf' ? pickData({ part: 'door' }) : material === 'spacer' || material === 'brass' || material === 'steel' ? UNTRACED_DATA : NO_DATA
const UNTRACED_DATA = { [UNTRACED]: true }
const NO_DATA = {}

/**
 * A part's userData: the brush's name, or v35 a glass part's unit data with the opening's id in its key (SPEC v35 rule
 * 4; unitData.ts). Glass has no other userData.
 */
const partUserData = (part: Pick<OpeningPart, 'material' | 'unit'>, owner: string) => (part.unit ? unitUserData(ownedUnit(owner, part.unit)) : brushPart(part))

/** A box part, its texture laid in metres. */
function PartMesh({ part, material, inert, owner }: { part: OpeningPart; material: MeshStandardMaterial; inert: boolean; owner: string }) {
  const [x, y, z] = part.size
  // v16: a shaped part's outline or a mitred part's slant (v34: or a spacer's ring), as a key, so the geometry is made again
  // only when it changes.
  const shaped = part.outline || part.slant || part.ring !== undefined ? JSON.stringify({ outline: part.outline, slant: part.slant, ring: part.ring }) : null
  // v21: glass keeps its pattern upright (glassUVs); only its coordinates change.
  const glass = part.material === 'glass'
  const geometry = useMemo(() => {
    const made = shaped === null ? metricUVs(new BoxGeometry(x, y, z)) : partGeometry({ ...part, ...JSON.parse(shaped) })
    return glass ? glassUVs(made) : made
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the part
  }, [x, y, z, shaped, glass])
  useEffect(() => () => geometry.dispose(), [geometry])
  const userData = useMemo(() => partUserData(part, owner), [part, owner])
  return (
    <mesh
      position={partPosition(part)}
      geometry={geometry}
      material={material}
      userData={userData}
      castShadow={part.castShadow}
      receiveShadow
      raycast={inert ? noRaycast : Mesh.prototype.raycast}
    />
  )
}

/** A part bent along a curved wall: its points are already where they stand in the world. */
function BentPartMesh({ part, material, inert, owner }: { part: BentPart; material: MeshStandardMaterial; inert: boolean; owner: string }) {
  const geometry = useMemo(() => bentGeometry(part), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  const userData = useMemo(() => partUserData(part, owner), [part, owner])
  return (
    <mesh
      geometry={geometry}
      material={material}
      userData={userData}
      castShadow={part.castShadow}
      receiveShadow
      raycast={inert ? noRaycast : Mesh.prototype.raycast}
    />
  )
}

/** v57: the parts of each solid material, as one mesh per material. Left out when they are not solid, so that each is drawn as before. */
function solidGroups<Part extends { material: PartMaterial }>(parts: readonly Part[]): [PartMaterial, Part[]][] {
  const groups = new Map<PartMaterial, Part[]>()
  for (const part of parts) if (SOLID.includes(part.material)) groups.set(part.material, [...(groups.get(part.material) ?? []), part])
  return [...groups]
}

/**
 * v57: the flat parts of one material as one mesh. Its geometry is made anew only when the parts differ by value, not when a colour
 * changes (the key stands for them).
 */
function MergedMesh({ parts, material, inert }: { parts: OpeningPart[]; material: MeshStandardMaterial; inert: boolean }) {
  // A handle is told by its id, not by its thousands of numbers (SPEC v57, the handles' triangles).
  const key = JSON.stringify(parts.map(({ mesh, ...part }) => ({ ...part, mesh: mesh?.id })))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the parts
  const geometry = useMemo(() => mergedGeometry(parts), [key])
  useEffect(() => () => geometry.dispose(), [geometry])
  const kind = parts[0].material
  const userData = useMemo(() => brushPart({ material: kind }), [kind])
  return (
    <mesh
      geometry={geometry}
      material={material}
      userData={userData}
      castShadow={parts.every((part) => part.castShadow)}
      receiveShadow
      raycast={inert ? noRaycast : Mesh.prototype.raycast}
    />
  )
}

/** v57: the bent parts of one material as one mesh, as MergedMesh draws the flat ones. */
function BentMergedMesh({ parts, material, inert }: { parts: BentPart[]; material: MeshStandardMaterial; inert: boolean }) {
  const geometry = useMemo(() => mergedBentGeometry(parts), [parts])
  useEffect(() => () => geometry.dispose(), [geometry])
  const kind = parts[0].material
  const userData = useMemo(() => brushPart({ material: kind }), [kind])
  return (
    <mesh
      geometry={geometry}
      material={material}
      userData={userData}
      castShadow={parts.every((part) => part.castShadow)}
      receiveShadow
      raycast={inert ? noRaycast : Mesh.prototype.raycast}
    />
  )
}

/**
 * Lands the drag: one commit if the new spot is valid and different, else the
 * opening stays where it was. Either way the ghost goes. A house changed since the
 * press (an undo, say) is not the one the drag was made on, so nothing lands.
 */
function finishMove(id: Id, pressedOn: HouseDoc | null): void {
  const { ghost, hide } = useOpeningGhost.getState()
  const { doc } = useHouse.getState()
  const [moved, problem] = [releasePlace(doc, ghost, id), moveProblem(doc, ghost, id)]
  hide()
  if (doc !== pressedOn) return
  // v57: it goes back to where it was, and says why.
  if (problem) useUI.getState().toast(problem)
  if (moved === null) return
  const { commit } = useHouse.getState()
  // v44 (SPEC v44 E2, E3): along its run, on the wall under its centre, joined at a corner it was snapped onto.
  commit(`Move ${labelOf(doc, moved).toLowerCase()}`, (draft) => {
    draft.openings[id] = structuredClone(moved)
  })
}

/** v44: the wall of its run under the pointer, and where along it, from its event point on the opening. */
const wallUnderEvent = (opening: Opening, event: ThreeEvent<PointerEvent | MouseEvent>) => {
  const run = runOf(useHouse.getState().doc, opening)
  return run.length ? wallAt(run, alongRunAt(run, { x: event.point.x, z: event.point.z })) : null
}

interface OpeningMeshProps {
  opening: Opening
  wall: Wall
  tool: ToolId
  selected: boolean
  /** v16: where it meets its twin, as one half of a corner window; v44: at one end or both */
  corners?: readonly CornerCut[]
  /** v44 (SPEC v44 D2): the line it is drawn along, its run's, and whether that is straight (one line, any walls) */
  line?: Line
  straight?: boolean
  /** v57: drawn as a sliding door's panels or a glass door's leaves (slidesIn, from the stored opening) */
  slides: Slides
}

export function OpeningMesh({ opening: stored, wall, tool, selected, corners, line = wallLine(wall), straight = !arcOf(wall), slides }: OpeningMeshProps) {
  // v44 (SPEC v44 P2): one up through a floor onto a level not drawn is drawn cut off at the walls' drawn top.
  const clip = useOpeningClip(stored)
  const opening = useMemo(() => (clip !== null && stored.sill + stored.height > clip ? { ...stored, height: Math.max(0, clip - stored.sill) } : stored), [stored, clip])
  const { id, wallId, flip, offset, width, height, sill } = opening
  const { center, rotationY } = openingPlacement(wall, offset, width)
  // An opening stands on its wall's level. Below the active level it answers only the select tool and the brush.
  const place = useLevelPlace(wall.levelId)
  // v13: its sill counts from the wall's bottom, which may stand on a platform (SPEC v13 rule 11).
  const base = place.base + bottomOf(wall)
  // v44 (SPEC v44 E1): and the opening tool, which takes any shown wall.
  const inert = place.relation === 'below' && tool !== 'select' && tool !== 'paint' && tool !== 'opening'
  // On a curve every opening is bent along it (v16: doors and holes too), with the group left at the origin.
  // v44 (SPEC v44 D2): along its run's line; a run that is one straight line draws it as on one straight wall.
  const bent = bendsWithWall(opening) && !straight
  // Where the frame stands across the wall: its face, and its depth (SPEC v12 rule 12).
  const site = useMemo(() => openingSite(wall, opening), [wall, opening])
  // v34: the glass unit drawn; an opening bent along a curve keeps its glass sweep's own thickness (SPEC v34 rule 1).
  const unit = bent ? undefined : opening.unit
  const parts = useMemo(() => (bent ? [] : drawnParts(opening, flip, slides, site, corners, unit)), [bent, opening, flip, slides, site, corners, unit])
  const bentParts = useMemo(() => (bent ? bentOpeningParts(line, opening, offset, site, flip, corners, slides) : []), [bent, line, opening, offset, site, flip, corners, slides])
  // v57: the parts of each solid material, worked out once for each redraw.
  const solids = useMemo(() => solidGroups(parts), [parts])
  const bentSolids = useMemo(() => solidGroups(bentParts), [bentParts])
  // v44 (SPEC v44 rule 4): red whether selected or not when a later change left it where it may not stand.
  const tooHigh = useHouse((s) => !inert && standingProblems(s.doc).has(opening.id))
  const look: Look = tooHigh ? 'invalid' : 'plain'
  // v21: the look drawn, Classic or New (Plan and Elevation are Classic).
  const drawn = useLook()
  // Only once the press has moved does the opening give way to its ghost.
  const dragging = useOpeningGhost((s) => isDragging(s.ghost, id, offset))
  const resizing = useResizePreview((s) => isResized(s.preview, id))
  // Hidden, never unmounted: R3F drops a pointer capture when its object unmounts, which would end the drag.
  // v44: one up through a floor shows as far as the walls under it are drawn (SPEC v44 P2).
  const cut = useOpeningCut(stored)
  const hidden = dragging || resizing || hiddenByCut(stored, cut) || height <= 0
  // v14: hidden itself, or with its wall: nothing drawn. Its hole stays cut in the wall.
  const gone = useIsHidden('opening', opening)

  // Under select, opening and paint an opening takes the pointer, so the wall or ground behind does not also react.
  // Under the other tools it lets the event through, so the wall or ground behind gets it.
  const blocks = openingBlocksPointer(tool)
  // Where the drag's press started; null once the pointer has travelled far enough to mean it.
  const pressedAt = useRef<{ x: number; y: number } | null>(null)
  // The house as the drag's press found it.
  const pressedOn = useRef<HouseDoc | null>(null)
  // v20 rule 2: takes away the listener that gives the drag up when a second finger lands.
  const unwatch = useRef<(() => void) | null>(null)
  useEffect(() => () => unwatch.current?.(), [])

  const onMove = (event: ThreeEvent<PointerEvent>) => {
    if (blocks) event.stopPropagation()
    if (useOpeningGhost.getState().ghost?.movingId === id) {
      // A resized opening can sit off the move grid, so a shaky click must not snap it.
      const from = pressedAt.current
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) <= clickSlop()) return
      pressedAt.current = null
      // v44 (SPEC v44 E2): along its run, across the joints it may cross.
      const run = runOf(useHouse.getState().doc, opening)
      const next = alongUnderRay(run, event.ray, base + centreHeight(opening))
      if (next !== null) useOpeningGhost.getState().show({ wallId, offset: snapAlongRun(run, next), movingId: id })
      return
    }
    // Under the placement tool, hovering an opening is hovering the wall under it at that spot.
    if (openingMoveAction(tool) !== 'hover') return
    const under = wallUnderEvent(opening, event)
    if (under) hoverOpeningAt(under.wallId, under.along)
  }

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (blocks) event.stopPropagation()
    const action = openingClickAction(tool)
    if (action === 'select') {
      if (event.delta > clickSlop()) return
      useUI.getState().setSelection({ kind: 'opening', id })
    } else if (action === 'place') {
      const under = wallUnderEvent(opening, event)
      if (under) placeOpeningAt(under.wallId, under.along)
    }
  }

  // Pressing a selected opening starts a drag. The capture keeps moves and the release coming, even off the canvas.
  const pressDrag = (event: ThreeEvent<PointerEvent>) => {
    if (tool !== 'select' || !selected || event.button !== 0) return
    event.stopPropagation()
    ;(event.target as Element).setPointerCapture(event.pointerId)
    pressedAt.current = { x: event.clientX, y: event.clientY }
    pressedOn.current = useHouse.getState().doc
    useOpeningGhost.getState().show({ wallId, offset, movingId: id })
    unwatch.current?.()
    const target = event.target as Element
    const pointerId = event.pointerId
    const cancel = (lost: Event) => {
      if (!fingerCancelled(lost)) return
      unwatch.current?.()
      if (useOpeningGhost.getState().ghost?.movingId !== id) return
      target.releasePointerCapture(pointerId)
      pressedOn.current = null
      useOpeningGhost.getState().hide()
    }
    window.addEventListener('pointercancel', cancel)
    unwatch.current = () => {
      window.removeEventListener('pointercancel', cancel)
      unwatch.current = null
    }
  }

  const releaseDrag = (event: ThreeEvent<PointerEvent>) => {
    if (useOpeningGhost.getState().ghost?.movingId !== id) return
    event.stopPropagation()
    unwatch.current?.()
    ;(event.target as Element).releasePointerCapture(event.pointerId)
    finishMove(id, pressedOn.current)
    pressedOn.current = null
  }

  if (place.relation === 'above' || gone) return null
  return (
    <group
      position={bent ? [0, base, 0] : [center.x, base, center.z]}
      rotation-y={bent ? 0 : rotationY}
      userData={pickData({ selection: { kind: 'opening', id } })}
    >
      <group
        visible={!hidden}
        position={[0, sill + height / 2, 0]}
        onClick={onClick}
        onPointerMove={onMove}
        onPointerDown={pressDrag}
        onPointerUp={releaseDrag}
      >
        {solids.map(([material, group]) => (
          <MergedMesh key={material} parts={group} material={partMaterial(group[0], opening, look, drawn, unit)} inert={inert} />
        ))}
        {parts.map((part, i) => (SOLID.includes(part.material) ? null : <PartMesh key={i} part={part} material={partMaterial(part, opening, look, drawn, unit)} inert={inert} owner={id} />))}
        {bentSolids.map(([material, group]) => (
          <BentMergedMesh key={material} parts={group} material={partMaterial(group[0], opening, look, drawn)} inert={inert} />
        ))}
        {bentParts.map((part, i) => (SOLID.includes(part.material) ? null : <BentPartMesh key={i} part={part} material={partMaterial(part, opening, look, drawn)} inert={inert} owner={id} />))}
      </group>
    </group>
  )
}

/**
 * v56: compared by value, as the walls are (WallMeshes): a commit makes every object of the house anew, and every part of every
 * window was drawn again for it. A line is read only where the wall under the opening bends, and says nothing by value.
 */
const MemoOpeningMesh = memo(OpeningMesh, ({ line, ...before }, { line: next, ...after }) => ((before.straight && after.straight) || line === next) && sameValue(before, after))

export function OpeningMeshes() {
  const openings = useView((v) => v.openings)
  const walls = useView((v) => v.walls)
  const levels = useView((v) => v.levels)
  const selection = useUI((s) => s.selection)
  const tool = useUI((s) => s.tool)
  // v16: corner windows, found from the walls every time (SPEC v16 rule 9).
  const doc = useMemo(() => ({ ...useHouse.getState().doc, walls, openings, levels }), [walls, openings, levels])
  const corners = useMemo(() => cornerCuts(doc), [doc])

  return Object.values(openings).map((opening) => {
    const wall = walls[opening.wallId]
    if (!wall) return null
    const drawn = openingLine(doc, opening)
    return (
      <MemoOpeningMesh
        key={opening.id}
        opening={opening}
        wall={wall}
        tool={tool}
        selected={selection?.kind === 'opening' && selection.id === opening.id}
        corners={corners.get(opening.id)}
        line={drawn?.line}
        straight={drawn?.straight}
        slides={slidesIn(doc, wall, opening)}
      />
    )
  })
}
