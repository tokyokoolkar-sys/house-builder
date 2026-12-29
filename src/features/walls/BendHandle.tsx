// The handle that bows the selected wall (SPEC v9 Q7, v57 rule 17: without edit mode too): drag it, or double-click to straighten.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MeshBasicMaterial, Plane, Vector3, type Mesh } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { distance } from '../../core/geometry'
import { bottomOf, useLevelPlace } from '../../core/levels'
import { FREE_STEP } from '../../core/noSnap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Id, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { handleColor, pixelsPerMetre } from '../../scene/handleLook'
import { useInCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { HandleNumber } from '../../scene/HandleNumber'
import { HandleRim } from '../../scene/HandleRim'
import { keepClick } from '../../scene/handleSession'
import { raycastFirst } from '../../scene/pickFirst'
import { usePressedTwice } from '../../scene/pressedTwice'
import { shownPlace } from '../../scene/shownPlace'
import { sizeText } from '../../scene/typedSize'
import { bendLabel } from './bend'
import { useBendStore } from './bendStore'
import { useWallCutHeight } from './cutStore'
import { bendUnder } from './drawing'
import { bendWall } from './graph'
import { LOCKED, lockedWallChanged } from '../../core/lockFlags'
import type { HouseDoc } from '../../core/types'
import { holesOf } from '../openings/runs'
import { wallBands } from './joins'
import { BandedWallBody } from './WallBody'
import { outsideSide } from './thickness'
import { wallLeftNormal, wallMidpoint } from './wallMath'
import { clearSnapMark, eventSnapRadius, objectSnapAllowed, useSnapMark } from '../snapping'
import { clickSlop, doubleTap, fromFinger, touchScale } from '../../core/pointer'

const HANDLE_RADIUS = 0.18
/** from far away the handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 16
const PREVIEW_OPACITY = 0.4
/** v57: how far from its middle the handle reaches on screen, its rim with it: its number stands clear of that */
const HANDLE_REACH_PX = 11
const UP = { x: 0, y: 1, z: 0 }

// The drag plane: level with the handle, so the handle stays under the cursor.
const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()
const seen = new Vector3()

const validLook = new MeshBasicMaterial({ color: COLOR_POP, transparent: true, opacity: PREVIEW_OPACITY, depthWrite: false })
const invalidLook = new MeshBasicMaterial({
  color: COLOR_INVALID,
  transparent: true,
  opacity: INVALID_OPACITY,
  depthWrite: false,
})

/** A bend that would move, split, join or remove a locked wall is refused "Locked" (SPEC v14 rule 14). */
function bendOf(doc: HouseDoc, wallId: Id, bulge: number) {
  const result = bendWall(doc, wallId, bulge)
  return 'doc' in result && lockedWallChanged(doc, result.doc) ? { error: LOCKED } : result
}

/** Bends or straightens the wall as one undo step, or says why it cannot. */
function applyBend(wallId: Id, bulge: number): void {
  const result = bendOf(useHouse.getState().doc, wallId, bulge)
  if ('error' in result) useUI.getState().toast(result.error)
  if (!('doc' in result)) return
  useHouse.getState().commit('Bend wall', (draft) => {
    draft.walls = result.doc.walls
    draft.openings = result.doc.openings
    draft.shapes = result.doc.shapes
    // A member wall split or joined stays in its repeat (SPEC v13 rule 15).
    draft.repeats = result.doc.repeats
  })
}

/** The wall as it would stand with the new bulge, red where it may not. */
function Preview({ wall, cutHeight }: { wall: Wall; cutHeight: number }) {
  const doc = useHouse((s) => s.doc)
  const invalid = useMemo(() => 'error' in bendOf(doc, wall.id, wall.bulge), [doc, wall])
  const openings = useMemo(() => holesOf(doc, wall.id), [doc, wall.id])
  // Only the selected wall of the active level has a handle, so its own level is the active one.
  const bands = useMemo(
    () => wallBands({ ...doc, walls: { ...doc.walls, [wall.id]: wall } }, wall.levelId).get(wall.id)!,
    [doc, wall],
  )
  return <BandedWallBody wall={wall} openings={openings} cutHeight={cutHeight} bands={bands} materialFor={() => (invalid ? invalidLook : validLook)} />
}

interface Session {
  /** the bulge under the pointer; null until the press has travelled */
  bulge: number | null
  /** commit: true when the button was released, false when the drag is abandoned */
  end: (commit: boolean) => void
  from: { x: number; y: number }
}

/** Mounted for one selected wall; unmounting (deselect, tool switch) abandons a drag. `crowd`: the wall's other handles, when it stands among them. */
export function BendHandle({ wall, crowd, rank = 0 }: { wall: Wall; crowd?: HandleCrowd; rank?: number }) {
  const cutHeight = useWallCutHeight(wall.id)
  // v13: the wall's body starts at its bottom (on a platform), and its cut height counts from there.
  const base = useLevelPlace(wall.levelId).base + bottomOf(wall)
  /** the world height of the wall's current top */
  const top = base + cutHeight
  // Events can outrun renders, so the handlers read the ref; the state is what is drawn.
  const session = useRef<Session | null>(null)
  const [bulge, setBulge] = useState<number | null>(null)
  const [hovered, setHovered] = useState(false)
  const [held, setHeld] = useState(false)
  const bent = useMemo(() => (bulge === null || bulge === wall.bulge ? null : { ...wall, bulge }), [wall, bulge])
  const middle = wallMidpoint(bent ?? wall)
  const handle = useRef<Mesh>(null)
  useInCrowd(crowd, rank, handle, handle, held)

  // The scale is the mesh's own, so what can be picked grows with what is drawn.
  useFrame(({ camera, size }) => {
    const mesh = handle.current
    if (!mesh) return
    // How far in front of the camera, and what a metre there covers on screen.
    const depth = -seen.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    const small = (HANDLE_MIN_PX * touchScale()) / 2 / HANDLE_RADIUS / metre
    // Among others it does not grow over them from near by.
    mesh.scale.setScalar(crowd ? small : Math.max(1, small))
  })

  useLayoutEffect(() => {
    useBendStore.setState({ bending: bent ? wall.id : null })
    return () => useBendStore.setState({ bending: null })
  }, [bent, wall.id])
  useEffect(() => () => session.current?.end(false), [])
  // Asked first, so that Select does not drop the selection with the drag.
  useToolKey(
    'Escape',
    () => {
      if (!session.current) return false
      session.current.end(false)
      return true
    },
    true,
  )

  // v57: a double-click straightens only when both its presses were here: the first may have been the click that selected the wall.
  const pressed = usePressedTwice()
  const straighten = () => {
    if (pressed.twice()) applyBend(wall.id, 0)
  }

  const normal = wallLeftNormal(wall)
  /** v57: a typed bend goes the way the wall bows now, and a straight wall's out of its room. */
  const type = (bow: number) => {
    const right = wall.bulge === 0 ? outsideSide(useHouse.getState().doc, wall) === 'right' : wall.bulge < 0
    applyBend(wall.id, (right ? -bow : bow) + 0)
  }

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    event.stopPropagation()
    pressed.press()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    // An undo or any other change while held: the release commits nothing, so the redo survives.
    const pressedOn = useHouse.getState().doc

    const end = (commit: boolean) => {
      const finished = session.current
      if (!finished) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      setBulge(null)
      setHeld(false)
      clearSnapMark()
      target.releasePointerCapture(event.pointerId)
      if (!commit || finished.bulge !== null) keepClick(event)
      if (commit && finished.bulge !== null && useHouse.getState().doc === pressedOn) applyBend(wall.id, finished.bulge)
    }
    // On the window, so a release anywhere ends the drag, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { bulge: null, end, from: { x: event.clientX, y: event.clientY } }
    setHeld(true)
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const held = session.current
    if (!held) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return held.end(false)
    const travelled = Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y)
    if (held.bulge === null && travelled <= clickSlop()) return
    // A ray that misses the plane keeps the last bulge.
    level.constant = -top
    if (!event.ray.intersectPlane(level, hit)) return
    // A smooth bend in reach of the pointer takes the drag, with the marker on the handle's new place (SPEC v11 rule 7).
    const under = bendUnder(wall, useHouse.getState().doc, { x: hit.x, z: hit.z }, eventSnapRadius(event, middle, top), objectSnapAllowed(event.nativeEvent))
    if (under.smooth) useSnapMark.getState().show({ at: wallMidpoint({ ...wall, bulge: under.bulge }), mark: 'mid', y: top })
    else clearSnapMark()
    held.bulge = under.bulge
    setBulge(held.bulge)
  }

  return (
    <>
      {bent ? (
        <group position-y={base}>
          <Preview wall={bent} cutHeight={cutHeight} />
        </group>
      ) : null}
      <mesh
        ref={handle}
        name="bend-handle"
        position={[middle.x, top, middle.z]}
        renderOrder={10}
        raycast={raycastFirst}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
        // Otherwise the ground behind hears the click and drops the selection. A finger's double-tap straightens (v20 rule 1).
        onClick={(event) => {
          event.stopPropagation()
          if (doubleTap(event)) straighten()
        }}
        onDoubleClick={(event) => {
          event.stopPropagation()
          // A finger's double-tap was taken by its second tap, above.
          if (!fromFinger(event)) straighten()
        }}
      >
        <sphereGeometry args={[HANDLE_RADIUS, 24, 16]} />
        <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
        <HandleRim shape="sphere" radius={HANDLE_RADIUS} renderOrder={10} />
      </mesh>
      {/* v57 (SPEC v57 rules 14 and 16): how far the wall bows. A straight one says so only while it is pointed at. */}
      <HandleNumber
        name="bend"
        word="Bend"
        named
        at={() => shownPlace(handle.current)}
        out={UP}
        aside={{ x: normal.x, y: 0, z: normal.z }}
        reachPx={HANDLE_REACH_PX * touchScale()}
        value={() => Math.abs(wall.bulge)}
        rule={{ min: 0, max: distance(wall.a, wall.b) / 2, step: FREE_STEP }}
        format={sizeText}
        text={() => (bent ? bendLabel(bent) : null)}
        quiet={wall.bulge === 0}
        pointed={hovered}
        held={held}
        onType={type}
      />
    </>
  )
}
