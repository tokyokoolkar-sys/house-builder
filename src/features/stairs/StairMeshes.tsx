// The saved stairs. Under the select tool a click selects one and a press on a selected one moves it;
// under other tools they neither react nor block, so whatever is behind gets the event.
import type { ThreeEvent } from '@react-three/fiber'
import { Fragment, memo, useMemo } from 'react'
import { Plane, Vector3 } from 'three'
import { bottomOf, levelIndex, stairRise, useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { Id, Stair } from '../../core/types'
import { virtualOf } from '../../core/virtual'
import { StairRailing } from '../voids/RailingMeshes'
import { useUI } from '../../core/ui'
import { beginStairDrag, dragStairTo, endStairDrag, pastClickSlop, useStairDrag, useStairHeld } from './stairDrag'
import type { OpenSides } from './handrails'
import { openSides } from './openSides'
import { StairParts } from './StairParts'
import { stairProblem } from './stairRules'
import { reachesAbove } from './landing'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'
import { eventSnapRadius } from '../snapping'
import { keepsPress, selects } from '../railings/railingPress'
import { stairStyleOf } from '../stairStyles/layout'

// The stair tool draws its ghost with them.
export { StairParts }

/** Re-levelled to the press's height on every move, so the grip stays where it was taken. */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

function StairMesh({ stair }: { stair: Stair }) {
  // While the stair is dragged, it is drawn where the drag has it.
  const drawn = useStairDrag((s) => (s.drag?.stair.id === stair.id ? s.drag.stair : stair))
  // v55 (SPEC v55 rule 34): a saved one too, when something has been put or changed round it since. By value: the sentence or
  // null. Asked of the house as stored, as its card, its arrows and the tool ask, so that red never comes without its reason:
  // no copy of a repeat counts, and a copy of a stair is never red itself.
  const problem = useHouse((s) => (virtualOf(stair.id) ? null : stairProblem(s.doc, drawn)))
  const { base, relation } = useLevelPlace(stair.levelId)
  // v13: its rise and bottom are its own (a platform under its foot, a climb to one under its head), not the level's.
  const height = useHouse((s) => stairRise(s.doc, drawn))
  // v55 (SPEC v55 rule 11): read from the house as shown, as Walk does; as text, so it is drawn anew only when they change.
  // One in a style asks for itself (stairStyles/layout stairSite).
  const styled = stairStyleOf(drawn) !== undefined
  const sides = useView((view) => (!styled && drawn.handrail === 'auto' ? JSON.stringify(openSides(view, drawn)) : null))
  const open = useMemo(() => (sides ? (JSON.parse(sides) as OpenSides) : undefined), [sides])
  const selected = useUI((s) => s.selection?.kind === 'stair' && s.selection.id === stair.id)
  const selecting = useUI((s) => s.tool === 'select')
  const painting = useUI((s) => s.tool === 'paint')
  // The measure tool reads its own rays against the stair (SPEC v14 rule 12); its clicks stay the select tool's.
  const measuring = useUI((s) => s.tool === 'measure')
  const hidden = useIsHidden('stair', stair)
  if (relation === 'above' || hidden) return null
  // Any shown stair answers the select tool and the brush, whatever the active level.
  const live = selecting

  // Only a selected stair moves. A press on an unselected one selects it on click.
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0 || !selected) return
    event.stopPropagation()
    beginStairDrag(stair, event)
  }
  const move = (event: ThreeEvent<PointerEvent>) => {
    const { drag } = useStairDrag.getState()
    // Checked before stopPropagation: another drag passing over this stair must reach its own object.
    if (!drag || drag.stair.id !== stair.id) return
    event.stopPropagation()
    // The button is no longer down, so the release went unseen: give the drag up, commit nothing.
    if (!(event.buttons & 1)) return endStairDrag(false)
    if (!pastClickSlop(drag.start, event)) return
    gripPlane.constant = -drag.grip.y
    if (!event.ray.intersectPlane(gripPlane, hit)) return
    const at = { x: hit.x, z: hit.z }
    // SPEC v11 rule 5: the moved stair fits the gap it lands in, unless Ctrl or the switch says no.
    dragStairTo(at, { radius: eventSnapRadius(event, at, drag.grip.y), ctrlKey: event.nativeEvent.ctrlKey })
  }

  return (
    <StairParts
      stair={drawn}
      open={open}
      height={height}
      base={base + bottomOf(drawn)}
      look={problem ? 'invalid' : 'solid'}
      pickable={live || painting || measuring}
      userData={pickData({ selection: { kind: 'stair', id: stair.id }, part: 'body' })}
      onClick={live ? selects({ kind: 'stair', id: stair.id }) : undefined}
      onPointerDown={live ? press : undefined}
      onPointerMove={live ? move : undefined}
    />
  )
}

/** v12: the railing round the stair's hole, on the level above; shown and picked as that level's things are. */
function HoleRailing({ stair, aboveId }: { stair: Stair; aboveId: Id }) {
  const { base, relation } = useLevelPlace(aboveId)
  const selecting = useUI((s) => s.tool === 'select')
  // The brush paints it, and the measure tool's rays land on it (SPEC v14 rule 12).
  const reading = useUI((s) => s.tool === 'paint' || s.tool === 'measure')
  if (relation === 'above') return null
  const selection = { kind: 'stair' as const, id: stair.id }
  return (
    // v55 (SPEC v55 rule 46): a click on it selects the stair; pulling at it moves nothing.
    <group position-y={base} userData={pickData({ selection })} {...(selecting ? { onClick: selects(selection), onPointerDown: keepsPress } : {})}>
      <StairRailing stair={stair} pickable={relation === 'active' || selecting || reading} />
    </group>
  )
}

function StairRailingMount({ stair: saved }: { stair: Stair }) {
  // v55 (SPEC v55 rule 31): while an arrow holds the stair, the railing goes with it.
  const held = useStairHeld()
  const stair = held?.id === saved.id ? held : saved
  const aboveId = useHouse((s) => s.doc.levels[levelIndex(s.doc, stair.levelId) + 1]?.id)
  // v13: only a stair whose top reaches the floor above cuts a hole there, so only it has a railing.
  const reaches = useHouse((s) => reachesAbove(s.doc, stair))
  // v14: a hidden stair's railing goes with it; its hole stays.
  const hidden = useIsHidden('stair', stair)
  // Repeat copies cut no hole (they are not part of slabs), so they have no railing either.
  if (!stair.railing || !aboveId || !reaches || virtualOf(stair.id) || hidden) return null
  return <HoleRailing stair={stair} aboveId={aboveId} />
}

// Compared by value: a commit can make every object of the house anew (core/store.ts), so another one says nothing.
const MemoStairMesh = memo(StairMesh, (before, after) => JSON.stringify(before.stair) === JSON.stringify(after.stair))

export function StairMeshes() {
  const stairs = useView((v) => v.stairs)
  return Object.values(stairs).map((stair) => (
    <Fragment key={stair.id}>
      <MemoStairMesh stair={stair} />
      <StairRailingMount stair={stair} />
    </Fragment>
  ))
}
