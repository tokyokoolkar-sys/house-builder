// v55 (SPEC v55 rules 14 and 19): a stair and the railings in one of the finished styles, for the places that draw the Plain ones:
// stairs/StairParts, voids/RailingMeshes and railings/RailingMeshes. Each is laid out anew only when its own numbers change: what
// it reads of the house comes as text.
import { useMemo } from 'react'
import { DEFAULT_FINISH } from '../../core/finishes'
import { STYLE_COLOURS } from '../../core/stairStyles'
import { useHouse } from '../../core/store'
import { stairRise } from '../../core/levels'
import { stairDirection } from '../../core/stairs'
import type { Railing, Stair, StairStyle, Void } from '../../core/types'
import { useView } from '../../core/view'
import { surfaceMaterial } from '../finishes/materials'
import { glassOfItem } from '../glass/glassModel'
import { railingLayout, railingWallsNear, stairLayout, stairSite, voidLayout, voidSite, type StairSite, type StyledStair, type VoidSite } from './layout'
import type { WallBody } from './legs'
import { seeThrough, type Drawn } from './ghost'
import { yawOf } from './parts'
import { StyleParts } from './StyleParts'

/** the fields a layout is worked out from, as text */
const shapeOf = ({ at, dir, width, kind, turn, split, bends, handrail, going, style }: StyledStair) => JSON.stringify({ at, dir, width, kind, turn, split, bends, handrail, going, style })

type AnyStair = StyledStair & Partial<Stair>

function useStairLayout(stair: AnyStair & { style: StairStyle }, height: number, given?: string) {
  // A new stair under the tool's pointer stands in no house yet: it has all its rails.
  const read = useView((view) => (given === undefined && stair.id && stair.levelId && view.levels.some(({ id }) => id === stair.levelId) ? JSON.stringify(stairSite(view, stair as Stair)) : null))
  const site = given ?? read
  const shape = shapeOf(stair)
  return useMemo(() => stairLayout(JSON.parse(shape) as typeof stair, height, site ? (JSON.parse(site) as StairSite) : undefined), [shape, height, site])
}

const stairWood = (stair: AnyStair, look: Drawn = 'solid') => surfaceMaterial('stair', stair.finish ?? DEFAULT_FINISH.stair(), seeThrough(look))
const stairFrame = (stair: AnyStair & { style: StairStyle }, look: Drawn = 'solid') => surfaceMaterial('trim', stair.frame ?? STYLE_COLOURS[stair.style].frame, seeThrough(look))

/** A styled stair, in the group StairParts places at its foot. */
export function StyledStairParts({ stair, height, site, look, pickable }: { stair: AnyStair & { style: StairStyle }; height: number; site?: string; look: Drawn; pickable: boolean }) {
  const { stair: parts, rails } = useStairLayout(stair, height, site)
  return <StyleParts parts={parts} rails={rails} wood={stairWood(stair, look)} frame={stairFrame(stair, look)} owner={`stair:${stair.id ?? 'new'}`} pickable={pickable} look={look} />
}

/** The railing round a styled stair's hole; in a group at the base of the level above. */
export function StyledHoleRailing({ stair, pickable }: { stair: Stair & { style: StairStyle }; pickable: boolean }) {
  const height = useHouse((s) => stairRise(s.doc, stair))
  const { hole } = useStairLayout(stair, height)
  return (
    <group position={[stair.at.x, -height, stair.at.z]} rotation-y={yawOf(stairDirection(stair.dir))}>
      <StyleParts parts={hole} wood={stairWood(stair)} frame={stairFrame(stair)} owner={`stair:${stair.id}:hole`} pickable={pickable} />
    </group>
  )
}

/** The railing round a drawn opening. `site` is given for one that waits to be placed (v57). */
export function StyledVoidRailing({ shape, style, site: given, pickable, look = 'solid' }: { shape: Void; style: StairStyle; site?: string; pickable: boolean; look?: Drawn }) {
  const site = useHouse((s) => given ?? JSON.stringify(voidSite(s.doc, shape)))
  const parts = useMemo(() => voidLayout(style, JSON.parse(site) as VoidSite), [style, site])
  const own = STYLE_COLOURS[style]
  return <StyleParts parts={parts} wood={surfaceMaterial('trim', shape.railingRail ?? own.wood.trim, seeThrough(look))} frame={surfaceMaterial('trim', shape.railingFinish, seeThrough(look))} owner={`void:${shape.id}`} pickable={pickable} look={look} />
}

/** A railing on its own, in a group at its foot. */
export function StyledPlacedRailing({ railing, style, walls: given, pickable, look = 'solid' }: { railing: Railing; style: StairStyle; walls?: string; pickable: boolean; look?: Drawn }) {
  const walls = useView((view) => given ?? JSON.stringify(railingWallsNear(view, railing)))
  const shape = JSON.stringify({ nodes: railing.nodes, height: railing.height })
  const parts = useMemo(() => railingLayout(style, JSON.parse(shape) as Pick<Railing, 'nodes' | 'height'>, JSON.parse(walls) as WallBody[]), [style, shape, walls])
  return (
    <StyleParts
      parts={parts}
      wood={surfaceMaterial('trim', railing.rail ?? STYLE_COLOURS[style].wood.trim, seeThrough(look))}
      frame={surfaceMaterial('trim', railing.finish, seeThrough(look))}
      glass={glassOfItem(railing)}
      owner={`railing:${railing.id}`}
      selection={look === 'solid' ? { kind: 'railing', id: railing.id } : undefined}
      pickable={pickable}
      look={look}
    />
  )
}
