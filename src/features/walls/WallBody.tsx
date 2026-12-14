// The solid of one wall: v1's boxes where they will do, else prisms.
import { useEffect, useMemo } from 'react'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, type Material } from 'three'
import { PLAN_SECTION_COLOR } from '../../core/constants'
import { pickData, type PartName } from '../../core/pick'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Opening, Side, Wall, WallFinish } from '../../core/types'
import { wallThickness } from '../../core/wallFaces'
import { closedPrism } from '../shapes/cut/solids'
import { useCutPrisms, wallSideOf } from '../shapes/cut/targets'
import { useCutGeometry } from '../shapes/cut/useCut'
import { openingShape } from '../../core/openingShape'
import { arcOf } from './arc'
import { prismSurfaces, wallPrisms, type OpenEnd, type Prism, type Surface } from './footprint'
import type { Band, WallEnd } from './joins'
import { wallRotationY } from './wallMath'
import { boxesFor, faceFinishes, finishesAt, type RevealFace, type WallBox } from './wallShape'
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

/** What a face of `side` is at a stretch ending at `top`: the lower band where finishesAt shows it. */
const partName = (wall: Wall, side: Side, top: number): PartName => {
  const banded = finishesAt(wall, top)[side] === wall.band?.[side]?.finish
  return side === 'left' ? (banded ? 'bandA' : 'sideA') : banded ? 'bandB' : 'sideB'
}

/** Stand-in colours, one per part, so that prismSurfaces keeps each part in a group of its own. */
const MARKS: Partial<Record<string, PartName>> = { '#000001': 'sideA', '#000002': 'sideB', '#000003': 'bandA', '#000004': 'bandB' }
const mark = (color: `#${string}`): WallFinish => ({ kind: 'plaster', color })

function marked(wall: Wall): Wall {
  const { left, right } = wall.band ?? {}
  return {
    ...wall,
    finish: { left: mark('#000001'), right: mark('#000002') },
    band: { left: left && { ...left, finish: mark('#000003') }, right: right && { ...right, finish: mark('#000004') } },
  }
}

/** The real finish a part of the wall wears; the ends and top are chalk. */
const finishOf = (wall: Wall, part: PartName | null): WallFinish => {
  if (part === 'sideA') return wall.finish.left
  if (part === 'sideB') return wall.finish.right
  const band = part === 'bandA' ? wall.band?.left : part === 'bandB' ? wall.band?.right : undefined
  return band?.finish ?? DEFAULT_FINISH.wall()
}

/** The surfaces as one geometry, each a group whose material index `groupOf` gives. */
function surfaceGeometry(surfaces: readonly Surface[], groupOf: (surface: Surface) => number): BufferGeometry {
  const built = new BufferGeometry()
  built.setAttribute('position', new Float32BufferAttribute(surfaces.flatMap((surface) => surface.positions), 3))
  built.setAttribute('uv', new Float32BufferAttribute(surfaces.flatMap((surface) => surface.uvs), 2))
  let start = 0
  for (const surface of surfaces) {
    built.addGroup(start, surface.positions.length / 3, groupOf(surface))
    start += surface.positions.length / 3
  }
  built.computeVertexNormals()
  return built
}

interface PrismMesh {
  material: Material[]
  userData?: Record<string, unknown>
  shadows?: boolean
  raycast: Mesh['raycast']
}

/** One prism a cut shape reaches, closed and carved on its own; its groups are the whole wall's (`names`). */
function CutPrism({ wall, prism, y, names, mesh }: { wall: Wall; prism: Prism; y: number; names: readonly (PartName | null)[]; mesh: PrismMesh }) {
  const piece = useMemo(
    () => surfaceGeometry(prismSurfaces([closedPrism(prism)], marked(wall)), (surface) => names.indexOf(MARKS[surface.finish.color] ?? null)),
    [prism, wall, names],
  )
  useEffect(() => () => piece.dispose(), [piece])
  const key = `wall:${wall.id}:prism:${JSON.stringify(prism)}:${JSON.stringify(piece.groups)}`
  const shown = useCutGeometry(key, piece, new Matrix4().makeTranslation(0, y, 0), {
    faceGroup: (cutter) => Math.max(0, names.indexOf(partName(wall, wallSideOf(wall, cutter), prism.top))),
  })
  return <mesh geometry={shown} material={mesh.material} userData={mesh.userData} castShadow={mesh.shadows} receiveShadow={mesh.shadows} raycast={mesh.raycast} />
}

function Prisms({ wall, openings, cutHeight, ends, floor, materialFor, shadows, parts, raycast = meshRaycast, cutY, section, raised, open }: WallBodyProps) {
  const prisms = useMemo(() => wallPrisms(wall, openings, cutHeight, ends, floor, raised, open), [wall, openings, cutHeight, ends, floor, raised, open])
  const { finishes, names } = useMemo(() => {
    const names = prismSurfaces(prisms, marked(wall)).map((surface) => MARKS[surface.finish.color] ?? null)
    return { finishes: names.map((name) => finishOf(wall, name)), names }
  }, [prisms, wall])
  // The prisms a cut shape reaches are drawn apart, each carved as a solid of its own.
  const carved = useCutPrisms(prisms, cutY)
  const geometry = useMemo(() => {
    const kept = carved.size ? prisms.filter((prism) => !carved.has(prism)) : prisms
    return surfaceGeometry(prismSurfaces(kept, marked(wall)), (surface) => names.indexOf(MARKS[surface.finish.color] ?? null))
  }, [prisms, carved, wall, names])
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
          [...carved].map((prism, i) => <CutPrism key={i} wall={wall} prism={prism} y={cutY} names={names} mesh={mesh} />)}
    </>
  )
}

/** A box of the wall with its texture laid in metres: along the wall from its a end, and up from its floor. */
function boxGeometry({ from, to, bottom, top }: WallBox, thickness: number): BoxGeometry {
  const geometry = new BoxGeometry(to - from, top - bottom, thickness)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    // Only the two faces of the wall wear a pattern; the ends and top are chalk.
    if (Math.abs(normal.getZ(i)) < 0.5) continue
    uv.setXY(i, (from + to) / 2 + position.getX(i), (bottom + top) / 2 + position.getY(i))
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
  material: (finish: WallFinish) => Material
  names?: (PartName | null)[]
  shadows?: boolean
  raycast: Mesh['raycast']
  /** see WallBodyProps */
  cutY?: number
  /** v14: this box's top is Plan's cut (see WallBodyProps) */
  section?: boolean
}

function WallBoxMesh({ wall, box, finish, material, names, shadows, raycast, cutY, section }: WallBoxMeshProps) {
  const { from, to, bottom, top } = box
  const thickness = wallThickness(wall)
  // The faces round a recess wear the finish of the side it opens to, at this height (bands included).
  const faces = faceFinishes(finish)
  for (const [face, side] of Object.entries(box.reveal ?? {}) as [RevealFace, Side][]) faces[REVEAL_FACE[face]] = finish[side]
  const materials = faces.map(material)
  // v14: Plan's cut top (the box's +y face) is the section fill; the sides keep their finish.
  if (section) materials[BOX_TOP_FACE] = SECTION_MATERIAL
  // v12: a body off its line. The left side is the box's -z face, so an offset towards the left is -z.
  const across = -(wall.offset ?? 0)
  const geometry = useMemo(() => boxGeometry({ from, to, bottom, top }, thickness), [from, to, bottom, top, thickness])
  useEffect(() => () => geometry.dispose(), [geometry])
  // Where the mesh stands in the house, as the groups below place it: at the wall's a end, turned along it.
  const world = new Matrix4()
    .makeTranslation(wall.a.x, cutY ?? 0, wall.a.z)
    .multiply(new Matrix4().makeRotationY(wallRotationY(wall)))
    .multiply(new Matrix4().makeTranslation((from + to) / 2, (bottom + top) / 2, across))
  const shown = useCutGeometry(cutY === undefined ? null : `wall:${wall.id}:box:${from}:${to}:${bottom}:${top}`, geometry, world, {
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
  const { wall, openings, cutHeight, ends, floor, materialFor, shadows, parts, raycast = meshRaycast, cutY, section } = props
  const [atA, atB] = ends
  // v16: a shaped opening's hole follows its curve, which only prisms can draw (SPEC v16 rule 6).
  const shaped = openings.some((opening) => openingShape(opening) !== 'rect')
  if (props.raised || shaped || props.open?.length || arcOf(wall) || typeof atA !== 'number' || typeof atB !== 'number') return <Prisms {...props} />

  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation-y={wallRotationY(wall)}>
      {boxesFor(wall, openings, cutHeight, [atA, atB], floor).map((box, i) => (
        <WallBoxMesh
          key={i}
          wall={wall}
          box={box}
          finish={finishesAt(wall, box.top)}
          material={materialFor}
          // BoxGeometry's faces are +x, -x, +y, -y, +z (the right side) and -z (the left).
          names={parts ? [null, null, null, null, partName(wall, 'right', box.top), partName(wall, 'left', box.top)] : undefined}
          shadows={shadows}
          raycast={raycast}
          cutY={cutY}
          section={section && box.top >= cutHeight - SAME_HEIGHT}
        />
      ))}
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
