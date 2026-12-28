// The solid of one wall: v1's boxes where they will do, else prisms.
import { useEffect, useMemo } from 'react'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, type Material } from 'three'
import { PLAN_SECTION_COLOR } from '../../core/constants'
import { pickData, type PartName } from '../../core/pick'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Opening, Side, Wall, WallFinish } from '../../core/types'
import { wallThickness } from '../../core/wallFaces'
import { NO_RUNS, type UprightRuns } from '../finishes/levelRuns'
import { uprightFaceUVs, type UprightPlace } from '../finishes/uv'
import { closedPrism } from '../shapes/cut/solids'
import { useCutPrisms, wallSideOf } from '../shapes/cut/targets'
import { useCutGeometry } from '../shapes/cut/useCut'
import { openingShape } from '../../core/openingShape'
import { arcOf } from './arc'
import { prismSurfaces, wallPrisms, type OpenEnd, type Prism, type Surface } from './footprint'
import { clearPrisms, type Clear } from './clearance'
import type { Band, WallEnd } from './joins'
import { wallLength, wallRotationY } from './wallMath'
import { boxesFor, boxSkin, faceFinishes, facePart, finishesAt, wallSkin, type RevealFace, type WallBox, type WallSkin } from './wallShape'
import type { TopPoint } from './toRoof'

export interface WallBodyProps {
  wall: Wall
  openings: readonly Opening[]
  cutHeight: number
  ends: readonly [WallEnd, WallEnd]
  /** where the drawn stretch of height starts, from the wall's bottom; left out, the bottom */
  floor?: number
  /** the material for each finish the wall shows */
  materialFor: (finish: WallFinish) => Material
  shadows?: boolean
  /** tags its faces with the sides and bands they are, for the brush */
  parts?: boolean
  /** replaced for a wall no ray may hit */
  raycast?: Mesh['raycast']
  /** the height above the lot of the group the body is drawn in: given, the cut shapes overlapping it carve it (SPEC v10 Q17) */
  cutY?: number
  /** v14: Plan cuts this body at `cutHeight`: its cut top is a flat fill in the section colour (SPEC v14 rule 7) */
  section?: boolean
  /** v15: an "up to roof" wall's top (raisedTop), drawn instead of the flat one at `cutHeight`; always as prisms */
  raised?: readonly TopPoint[] | null
  /** v16: the ends whose corner block is cut out for a corner window (SPEC v16 rule 10); always as prisms */
  open?: readonly OpenEnd[]
  /** v56 (SPEC v56 rule 6): what of it is left out, inside another wall's opening through more than one storey; always as prisms */
  clear?: readonly Clear[]
  /**
   * v42 (SPEC v42 P1): the side whose finish its unpainted ends and top wear (skinSide). Given, they are drawn in their
   * own finish and tagged as parts of their own; left out (a stand-in body), they are chalk, as every other face.
   */
  outside?: Side
  /** v56 (SPEC v56 rule 1): the strip under an upper wall (stripWall): its top is under the wall, so it is no wall's top */
  strip?: boolean
  /** v43 (SPEC v43 J2): the runs its faces take u from (useWallRuns); left out, its own */
  runs?: UprightRuns
}

/** Plan's cut tops: unlit, so the section reads as one flat dark fill whatever the light. */
const SECTION_MATERIAL = new MeshBasicMaterial({ color: PLAN_SECTION_COLOR })
// A cap laid over a prism's own top, pulled towards the camera so it wins the depth test there.
const SECTION_CAP_MATERIAL = new MeshBasicMaterial({ color: PLAN_SECTION_COLOR, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
const SAME_HEIGHT = 1e-6
const noRaycast = () => null

/** The tops of the prisms that reach the cut, as one flat geometry wound to face up. */
function sectionCaps(prisms: readonly Prism[], cutHeight: number): BufferGeometry {
  const positions: number[] = []
  for (const { corners, top } of prisms) {
    if (top < cutHeight - SAME_HEIGHT) continue
    // A fan, as the prism's own top is built.
    for (let i = 1; i + 1 < corners.length; i++) {
      for (const corner of [corners[0], corners[i + 1], corners[i]]) positions.push(corner.x, top, corner.z)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  return geometry
}

/** Plan's section over a prism-built wall: a cap of its own, so the prisms' shared chalk (ends and top) is left alone. */
function SectionCaps({ prisms, cutHeight }: { prisms: readonly Prism[]; cutHeight: number }) {
  const geometry = useMemo(() => sectionCaps(prisms, cutHeight), [prisms, cutHeight])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry} material={SECTION_CAP_MATERIAL} raycast={noRaycast} />
}

// Always passed to the meshes, never left undefined, so that an inert wall can become pickable again.
const meshRaycast = Mesh.prototype.raycast

/**
 * Stand-in colours, one per part, so that prismSurfaces keeps each part in a group of its own. v42: the ends and top
 * have two each, the second for where they wear the outside's lower band while unpainted.
 */
const MARKS: Partial<Record<string, PartName>> = {
  '#000001': 'sideA',
  '#000002': 'sideB',
  '#000003': 'bandA',
  '#000004': 'bandB',
  '#000005': 'ends',
  '#000006': 'top',
  '#000007': 'ends',
  '#000008': 'top',
}
const mark = (color: `#${string}`): WallFinish => ({ kind: 'plaster', color })

function marked(wall: Wall): Wall {
  const { left, right } = wall.band ?? {}
  return {
    ...wall,
    finish: { left: mark('#000001'), right: mark('#000002') },
    band: { left: left && { ...left, finish: mark('#000003') }, right: right && { ...right, finish: mark('#000004') } },
  }
}

/** v42: the ends' and top's marks, as wallSkin picks their finish: their own, or the outside's band's or face's. */
function markedSkin(wall: Wall, outside: Side): WallSkin {
  const banded = (top: number) => finishesAt(wall, top)[outside] === wall.band?.[outside]?.finish
  return {
    ends: (top) => mark(!wall.ends && banded(top) ? '#000007' : '#000005'),
    top: (top) => mark(!wall.top && banded(top) ? '#000008' : '#000006'),
  }
}

/** The real finish a mark stands for; chalk for anything else (a jamb, a stand-in body's ends and top). */
const finishOf = (wall: Wall, outside: Side | undefined, color: string): WallFinish => {
  const band = (side: Side | undefined) => (side && wall.band?.[side]?.finish) || DEFAULT_FINISH.wall()
  if (color === '#000001') return wall.finish.left
  if (color === '#000002') return wall.finish.right
  if (color === '#000003') return band('left')
  if (color === '#000004') return band('right')
  if (color === '#000007' || color === '#000008') return band(outside)
  if (outside && color === '#000005') return wall.ends ?? wall.finish[outside]
  if (outside && color === '#000006') return wall.top ?? wall.finish[outside]
  return DEFAULT_FINISH.wall()
}

/** The prisms' surfaces with each part under its mark. */
const markedSurfaces = (prisms: readonly Prism[], wall: Wall, outside: Side | undefined, lift = 0) =>
  prismSurfaces(prisms, marked(wall), outside && markedSkin(wall, outside), lift)

/**
 * The surfaces as one geometry, each a group whose material index `groupOf` gives; v43 (SPEC v43 J2): its upright faces
 * laid by the one rule, at its place.
 */
function surfaceGeometry(surfaces: readonly Surface[], groupOf: (surface: Surface) => number, place: UprightPlace): BufferGeometry {
  const built = new BufferGeometry()
  built.setAttribute('position', new Float32BufferAttribute(surfaces.flatMap((surface) => surface.positions), 3))
  built.setAttribute('uv', new Float32BufferAttribute(surfaces.flatMap((surface) => surface.uvs), 2))
  let start = 0
  for (const surface of surfaces) {
    built.addGroup(start, surface.positions.length / 3, groupOf(surface))
    start += surface.positions.length / 3
  }
  built.computeVertexNormals()
  return uprightFaceUVs(built, undefined, place)
}

interface PrismMesh {
  material: Material[]
  userData?: Record<string, unknown>
  shadows?: boolean
  raycast: Mesh['raycast']
}

interface Groups {
  /** each group's mark, in material order */
  marks: readonly string[]
  /** each group's part, in material order */
  names: readonly (PartName | null)[]
}

/** One prism a cut shape reaches, closed and carved on its own; its groups are the whole wall's. */
function CutPrism({ wall, outside, prism, y, groups, mesh, runs = NO_RUNS }: { wall: Wall; outside?: Side; prism: Prism; y: number; groups: Groups; mesh: PrismMesh; runs?: UprightRuns }) {
  const { marks, names } = groups
  const piece = useMemo(
    () => surfaceGeometry(markedSurfaces([closedPrism(prism)], wall, outside, y), (surface) => marks.indexOf(surface.finish.color), { lift: y, runs: runs.runs }),
    [prism, wall, outside, marks, y, runs],
  )
  useEffect(() => () => piece.dispose(), [piece])
  const key = `wall:${wall.id}:prism:${JSON.stringify(prism)}:${JSON.stringify(piece.groups)}:${runs.key}`
  const shown = useCutGeometry(key, piece, new Matrix4().makeTranslation(0, y, 0), {
    faceGroup: (cutter) => Math.max(0, names.indexOf(facePart(wall, wallSideOf(wall, cutter), prism.top))),
  })
  return <mesh geometry={shown} material={mesh.material} userData={mesh.userData} castShadow={mesh.shadows} receiveShadow={mesh.shadows} raycast={mesh.raycast} />
}

function Prisms({ wall, openings, cutHeight, ends, floor, materialFor, shadows, parts, raycast = meshRaycast, cutY, section, raised, open, clear, boxed, outside, strip, runs = NO_RUNS }: WallBodyProps & { boxed?: boolean }) {
  const prisms = useMemo(() => {
    const cleared = clearPrisms(wallPrisms(wall, openings, cutHeight, ends, floor, raised, open, boxed), clear ?? [])
    return strip ? cleared.map((prism): Prism => ({ ...prism, topFace: undefined })) : cleared
  }, [wall, openings, cutHeight, ends, floor, raised, open, clear, boxed, strip])
  const { finishes, groups } = useMemo(() => {
    const marks = markedSurfaces(prisms, wall, outside).map((surface) => surface.finish.color)
    const groups: Groups = { marks, names: marks.map((color) => MARKS[color] ?? null) }
    return { finishes: marks.map((color) => finishOf(wall, outside, color)), groups }
  }, [prisms, wall, outside])
  const { marks, names } = groups
  // The prisms a cut shape reaches are drawn apart, each carved as a solid of its own.
  const carved = useCutPrisms(prisms, cutY)
  const geometry = useMemo(() => {
    const kept = carved.size ? prisms.filter((prism) => !carved.has(prism)) : prisms
    // v43 (SPEC v43 J2): v counts from the house's ground (the wall stands at cutY), u along its runs.
    return surfaceGeometry(markedSurfaces(kept, wall, outside, cutY ?? 0), (surface) => marks.indexOf(surface.finish.color), { lift: cutY ?? 0, runs: runs.runs })
  }, [prisms, carved, wall, outside, marks, cutY, runs])
  useEffect(() => () => geometry.dispose(), [geometry])
  const mesh: PrismMesh = { material: finishes.map(materialFor), userData: parts ? pickData({ parts: names }) : undefined, shadows, raycast }

  return (
    <>
      {/* A wall with nothing left to draw (an opening fills it) has no surfaces and so no materials: no mesh. */}
      {names.length === 0 ? null : (
        <mesh
          geometry={geometry}
          material={mesh.material}
          userData={mesh.userData}
          castShadow={shadows}
          receiveShadow={shadows}
          raycast={raycast}
        />
      )}
      {section ? <SectionCaps prisms={prisms} cutHeight={cutHeight} /> : null}
      {cutY === undefined
        ? null
        : // Keyed by place: reshaping the wall must not remount them, which would forget a failed cut and tell it again.
          [...carved].map((prism, i) => <CutPrism key={i} wall={wall} outside={outside} prism={prism} y={cutY} groups={groups} mesh={mesh} runs={runs} />)}
    </>
  )
}

/**
 * A box of the wall with its texture laid in metres: on its two faces along the wall from its a end and up from its
 * floor; v42, on its ends across the wall and up, on its top and bottom along the wall and across it.
 */
function boxGeometry({ from, to, bottom, top }: WallBox, thickness: number, lift: number): BoxGeometry {
  const geometry = new BoxGeometry(to - from, top - bottom, thickness)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    const [along, up, across] = [(from + to) / 2 + position.getX(i), (bottom + top) / 2 + position.getY(i), position.getZ(i)]
    // v43 (SPEC v43 J2): v up from the house's ground, the wall standing `lift` up.
    if (Math.abs(normal.getZ(i)) > 0.5) uv.setXY(i, along, up + lift)
    else if (Math.abs(normal.getX(i)) > 0.5) uv.setXY(i, across, up + lift)
    else uv.setXY(i, along, across)
  }
  return geometry
}

/** the BoxGeometry face of each side, in its order +x, -x, +y, -y, +z, -z */
const BOX_SIDE_FACE: Record<Side, number> = { right: 4, left: 5 }
/** the BoxGeometry face of each reveal (see WallBox.reveal) */
const REVEAL_FACE: Record<RevealFace, number> = { plus: 0, minus: 1, top: 2, bottom: 3 }
/** the BoxGeometry face that is the box's top */
const BOX_TOP_FACE = 2

interface WallBoxMeshProps {
  wall: Wall
  box: WallBox
  finish: Record<Side, WallFinish>
  /** v42: the finish of each of its faces that is the wall's end (+x, -x) or top; chalk for the others */
  skin: { plus?: WallFinish; minus?: WallFinish; top?: WallFinish }
  material: (finish: WallFinish) => Material
  names?: (PartName | null)[]
  shadows?: boolean
  raycast: Mesh['raycast']
  /** see WallBodyProps */
  cutY?: number
  /** v14: this box's top is Plan's cut (see WallBodyProps) */
  section?: boolean
  /** see WallBodyProps */
  runs: UprightRuns
}

function WallBoxMesh({ wall, box, finish, skin, material, names, shadows, raycast, cutY, section, runs }: WallBoxMeshProps) {
  const { from, to, bottom, top } = box
  const thickness = wallThickness(wall)
  const faces = faceFinishes(finish)
  if (skin.plus) faces[0] = skin.plus
  if (skin.minus) faces[1] = skin.minus
  if (skin.top) faces[BOX_TOP_FACE] = skin.top
  // The faces round a recess wear the finish of the side it opens to, at this height (bands included).
  for (const [face, side] of Object.entries(box.reveal ?? {}) as [RevealFace, Side][]) faces[REVEAL_FACE[face]] = finish[side]
  const materials = faces.map(material)
  // v14: Plan's cut top (the box's +y face) is the section fill; the sides keep their finish.
  if (section) materials[BOX_TOP_FACE] = SECTION_MATERIAL
  // v12: a body off its line. The left side is the box's -z face, so an offset towards the left is -z.
  const across = -(wall.offset ?? 0)
  const lift = cutY ?? 0
  const turn = wallRotationY(wall)
  // Where the mesh stands in the house, as the groups below place it: at the wall's a end, turned along it.
  const world = new Matrix4()
    .makeTranslation(wall.a.x, lift, wall.a.z)
    .multiply(new Matrix4().makeRotationY(turn))
    .multiply(new Matrix4().makeTranslation((from + to) / 2, (bottom + top) / 2, across))
  const place = JSON.stringify(world.elements)
  // v43 (SPEC v43 J2): its upright faces laid by the one rule, at its place in the house.
  const geometry = useMemo(
    () => uprightFaceUVs(boxGeometry({ from, to, bottom, top }, thickness, lift), undefined, { world: new Matrix4().fromArray(JSON.parse(place)), runs: runs.runs }),
    [from, to, bottom, top, thickness, lift, place, runs],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  const shown = useCutGeometry(cutY === undefined ? null : `wall:${wall.id}:box:${from}:${to}:${bottom}:${top}:${runs.key}`, geometry, world, {
    faceGroup: (cutter) => BOX_SIDE_FACE[wallSideOf(wall, cutter)],
  })
  return (
    <mesh
      position={[(from + to) / 2, (bottom + top) / 2, across]}
      geometry={shown}
      material={materials}
      userData={names ? pickData({ parts: names }) : undefined}
      castShadow={shadows}
      receiveShadow={shadows}
      raycast={raycast}
    />
  )
}

export function WallBody(props: WallBodyProps) {
  const { wall, openings, cutHeight, ends, floor, materialFor, shadows, parts, raycast = meshRaycast, cutY, section, outside } = props
  const [atA, atB] = ends
  // v16: a shaped opening's hole follows its curve, which only prisms can draw (SPEC v16 rule 6).
  const shaped = openings.some((opening) => openingShape(opening) !== 'rect')
  if (props.raised || shaped || props.open?.length || arcOf(wall) || typeof atA !== 'number' || typeof atB !== 'number') return <Prisms {...props} />
  // v56: one that would be boxes, but for what is left out of it, keeps the boxes' recesses.
  if (props.clear?.length) return <Prisms {...props} boxed />

  const length = wallLength(wall)
  const skin = outside && wallSkin(wall, outside)
  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation-y={wallRotationY(wall)}>
      {boxesFor(wall, openings, cutHeight, [atA, atB], floor).map((box, i) => {
        // v42 (SPEC v42 P2): the faces that are the wall's ends and top, in their own finish while there is a skin.
        const faces = skin ? boxSkin(box, length, [atA, atB], cutHeight) : { plus: false, minus: false, top: false }
        const is = props.strip ? { ...faces, top: false } : faces
        const [ends, top] = skin ? [skin.ends(box.top), skin.top(box.top)] : []
        return (
        <WallBoxMesh
          key={i}
          wall={wall}
          box={box}
          finish={finishesAt(wall, box.top)}
          skin={{ plus: is.plus ? ends : undefined, minus: is.minus ? ends : undefined, top: is.top ? top : undefined }}
          material={materialFor}
          // BoxGeometry's faces are +x, -x, +y, -y, +z (the right side) and -z (the left).
          names={parts ? [is.plus ? 'ends' : null, is.minus ? 'ends' : null, is.top ? 'top' : null, null, facePart(wall, 'right', box.top), facePart(wall, 'left', box.top)] : undefined}
          shadows={shadows}
          raycast={raycast}
          cutY={cutY}
          section={section && box.top >= cutHeight - SAME_HEIGHT}
          runs={props.runs ?? NO_RUNS}
        />
        )
      })}
    </group>
  )
}

/** The whole wall up to `cutHeight`, one body for each stretch of height whose ends are cut alike. */
export function BandedWallBody({ bands, cutHeight, section, raised, ...props }: Omit<WallBodyProps, 'ends' | 'floor'> & { bands: readonly Band[] }) {
  return bands
    .filter((band) => band.bottom < cutHeight)
    .map((band, i, shown) => (
      <WallBody
        key={band.bottom}
        {...props}
        floor={band.bottom}
        cutHeight={Math.min(cutHeight, band.top)}
        ends={band.ends}
        // Only the stretch the cut ends is cut; a lower one's top is under the next stretch.
        section={section && band.top >= cutHeight - SAME_HEIGHT}
        // v15: the top stretch rises to the roof.
        raised={i === shown.length - 1 && band.top >= cutHeight - SAME_HEIGHT ? raised : undefined}
      />
    ))
}
