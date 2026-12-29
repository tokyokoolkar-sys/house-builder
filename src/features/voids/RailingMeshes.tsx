// The railing along a void's open edges, and v12 round a stair's hole: steel posts and top rail, glass between. Measured from
// the void's level floor, so it goes in a group at the level's base.
import { memo, useEffect, useMemo } from 'react'
import { BoxGeometry, Mesh, MeshStandardMaterial, type Material } from 'three'
import { DEFAULT_GLASS, RAILING_HEIGHT } from '../../core/constants'
import { useLook } from '../../core/look'
import { useHouse } from '../../core/store'
import { pickData } from '../../core/pick'
import type { Stair, Vec2, Void } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { siteGlass } from '../glass/glassMaterial'
import { glassUVs } from '../glass/uv'
import {
  GLASS_BOTTOM,
  GLASS_THICKNESS,
  GLASS_TOP,
  POST_SIZE,
  RAIL_HEIGHT,
  RAIL_WIDTH,
  railingParts,
  stairRuns,
  voidRuns,
  type Run,
} from './railing'
import { nearBoxes, useNearby, type EndBox } from '../railings/nearby'
import { UNTRACED } from '../../scene/gi/giSource'
import { onePaneUnit, unitUserData, type GlassUnitData } from '../../scene/gi/glass/unitData'
import { INVALID, type Drawn } from '../stairStyles/ghost'
import { stairStyleOf } from '../stairStyles/layout'
import { StyledHoleRailing, StyledVoidRailing } from '../stairStyles/StyledStair'

/** the window's glass (openings/OpeningMeshes); it must not hide what lies behind it. v21: the Classic look's. */
const glass = new MeshStandardMaterial({
  color: '#cfe6ef',
  roughness: 0.85,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
})
const noRaycast = () => null

/** posts stop under the rail */
const POST_HEIGHT = RAILING_HEIGHT - RAIL_HEIGHT

interface PartProps {
  at: Vec2
  turn: number
  bottom: number
  /** along the run, up, across it */
  size: [number, number, number]
  material: Material
  pickable: boolean
  /** v21: a glass panel, whichever look's material it wears: never picked, casts no shadow; v35: and its unit */
  pane?: GlassUnitData
  /** v57: only seen where it would be */
  held?: boolean
}

function Part({ at, turn, bottom, size, material, pickable, pane, held = false }: PartProps) {
  // A box of its own size, so that a grain is laid in metres and not stretched with the part; v21: glass upright (glassUVs).
  const [length, height, depth] = size
  const glass = pane !== undefined
  const geometry = useMemo(() => {
    const box = metricUVs(new BoxGeometry(length, height, depth))
    return glass ? glassUVs(box) : box
  }, [length, height, depth, glass])
  useEffect(() => () => geometry.dispose(), [geometry])
  const paneKey = pane?.paneKey
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the paneKey stands for the unit
  const userData = useMemo(() => (held ? { [UNTRACED]: true } : pane ? unitUserData(pane) : pickData({ part: 'body' })), [paneKey, held])
  return (
    <mesh
      geometry={geometry}
      material={material}
      userData={userData}
      position={[at.x, bottom + size[1] / 2, at.z]}
      rotation-y={turn}
      castShadow={!glass && !held}
      receiveShadow={!held}
      raycast={pickable ? Mesh.prototype.raycast : noRaycast}
    />
  )
}

interface BarsProps {
  /** the runs as JSON text, so the parts are rebuilt only when the runs move */
  runs: string
  /** the posts and rail */
  steel: Material
  pickable: boolean
  /** v35: whose railing it is (`void:id`, `stair:id`), the start of its panels' unit keys */
  owner: string
  /** v57: another than `solid` is one that waits to be placed */
  look?: Drawn
}

/** The posts, rail and glass along these runs; shared by void and stair railings. */
export function RailingBars({ runs, steel, pickable, owner, look = 'solid' }: BarsProps) {
  const held = look !== 'solid'
  const { posts, rails, panels } = useMemo(() => railingParts(JSON.parse(runs) as Run[]), [runs])
  // v21: void and stair railings have no glass of their own, so New draws the default glass (SPEC v21 rule R2).
  const clear = siteGlass(glass, DEFAULT_GLASS, useLook())
  const pane = look === 'solid' ? clear : look === 'ghost' ? glass : INVALID
  const shape = useMemo(() => {
    const box = ({ at, turn }: { at: Vec2; turn: number }, bottom: number, size: [number, number, number]): EndBox => ({ at: [at.x, bottom + size[1] / 2, at.z], size, yaw: turn })
    const boxes = () => [
      ...posts.map((post) => box(post, 0, [POST_SIZE, POST_HEIGHT, POST_SIZE])),
      ...rails.map((rail) => box(rail, POST_HEIGHT, [rail.length, RAIL_HEIGHT, RAIL_WIDTH])),
      ...panels.map((panel) => box(panel, GLASS_BOTTOM, [panel.length, GLASS_TOP - GLASS_BOTTOM, GLASS_THICKNESS])),
    ]
    return pickable ? nearBoxes(boxes) : null
  }, [posts, rails, panels, pickable])
  return (
    <group ref={useNearby(shape)}>
      {posts.map(({ at, turn }, i) => (
        <Part key={`post-${i}`} at={at} turn={turn} bottom={0} size={[POST_SIZE, POST_HEIGHT, POST_SIZE]} material={steel} pickable={pickable} held={held} />
      ))}
      {rails.map(({ at, turn, length }, i) => (
        <Part key={`rail-${i}`} at={at} turn={turn} bottom={POST_HEIGHT} size={[length, RAIL_HEIGHT, RAIL_WIDTH]} material={steel} pickable={pickable} held={held} />
      ))}
      {panels.map(({ at, turn, length }, i) => (
        <Part
          key={`glass-${i}`}
          at={at}
          turn={turn}
          bottom={GLASS_BOTTOM}
          size={[length, GLASS_TOP - GLASS_BOTTOM, GLASS_THICKNESS]}
          material={pane}
          pickable={pickable}
          held={held}
          // v35 (SPEC v35 rule 4): a one-pane unit of the panel's thickness, known by where the panel stands.
          pane={onePaneUnit(`${owner}:${at.x.toFixed(3)},${at.z.toFixed(3)}`, GLASS_THICKNESS)}
        />
      ))}
    </group>
  )
}

/** `pickable` is false below the active level, where it is only a picture. */
function PlainRailing({ shape, pickable }: { shape: Void; pickable: boolean }) {
  // As text, so it re-renders only when the runs move, not on every commit.
  const runs = useHouse((s) => JSON.stringify(voidRuns(s.doc, shape)))
  return <RailingBars runs={runs} steel={surfaceMaterial('trim', shape.railingFinish)} pickable={pickable} owner={`void:${shape.id}`} />
}

/** v55 (SPEC v55 rule 14): in its style, or Plain. */
function RailingView({ shape, pickable }: { shape: Void; pickable: boolean }) {
  if (shape.railingStyle) return <StyledVoidRailing shape={shape} style={shape.railingStyle} pickable={pickable} />
  return <PlainRailing shape={shape} pickable={pickable} />
}

export const Railing = memo(RailingView)

/**
 * v12: the railing round a stair's hole, measured from the floor of the level above, so it goes in a group at that
 * level's base. Posts and rail wear the stair's own finish.
 */
function PlainStairRailing({ stair, pickable }: { stair: Stair; pickable: boolean }) {
  const runs = useHouse((s) => JSON.stringify(stairRuns(s.doc, stair)))
  return <RailingBars runs={runs} steel={surfaceMaterial('stair', stair.finish)} pickable={pickable} owner={`stair:${stair.id}`} />
}

/** v55 (SPEC v55 rule 14): in the stair's style, or Plain. */
function StairRailingView({ stair, pickable }: { stair: Stair; pickable: boolean }) {
  const style = stairStyleOf(stair)
  if (style) return <StyledHoleRailing stair={{ ...stair, style }} pickable={pickable} />
  return <PlainStairRailing stair={stair} pickable={pickable} />
}

export const StairRailing = memo(StairRailingView)
