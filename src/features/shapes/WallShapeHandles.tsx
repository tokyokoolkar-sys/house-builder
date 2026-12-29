// What a shape selected alone in build mode has because of the knife and its wall: a prism's push arrow (SPEC v10
// Q16), and an attached shape's body, which drags along the wall (Q14). Mounted under the select tool.
import { useIsUnhandled } from '../../core/visibility'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { useLevelPlace } from '../../core/levels'
import { pickData } from '../../core/pick'
import { OFF_LOT } from '../../core/pullEdge'
import { shapeStep } from '../../core/snap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { FreeShape, HouseDoc } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import type { HandleCrowd } from '../../scene/handleCrowd'
import { followWall, isAttached, type Attached } from './attach'
import { setCutDragging, setCutPreview } from './cut/cutStore'
import { riseOf, standsAlong } from './flat'
import { shapeLocalGeometry, shapePose } from './geometry'
import { hasRoom } from './knife/seat'
import { cutIntoOf, pushed, pushShape, pushValue, withPush } from './push'
import { PushArrow } from './PushArrow'
import { ShapeGhost } from './ShapeGhost'
import { slid, slideGrip, type SlideGrip } from './slide'
import { clickSlop } from '../../core/pointer'

function PrismPush({ shape: stored, crowd }: { shape: FreeShape; crowd: HandleCrowd }) {
  const doc = useHouse((s) => s.doc)
  // As the push will leave it: a flat one of an older save is wrapped on its curved wall.
  const shape = useMemo(() => followWall(doc, stored), [doc, stored])
  const [held, setHeld] = useState<number | null>(null)
  const into = useMemo(() => cutIntoOf(doc, shape), [doc, shape])
  const pose = useMemo(() => shapePose(doc, shape), [doc, shape])
  const centre = useMemo(() => new Vector3(0, shape.size.y / 2, 0).applyMatrix4(pose), [pose, shape.size.y])
  const preview = useMemo(() => {
    const result = held === null ? null : pushed(held, into, shape.bend)
    return result && withPush(shape, result)
  }, [shape, held, into])
  // On its wall a prism's own turn is not all of its pose, so there its way out is read off that.
  const shown = preview ?? shape
  const out = useMemo(() => (shown.attach ? new Vector3(0, 0, 1).transformDirection(pose) : standsAlong(shown)), [shown, pose])
  // The cuts follow the push as it is held (SPEC v10 Q18).
  useEffect(() => void (preview && setCutPreview([preview])), [preview])
  return (
    <>
      {preview ? <ShapeGhost shape={preview} invalid={!hasRoom(doc, preview)} /> : null}
      <PushArrow
        centre={centre}
        out={out}
        rise={riseOf(shown)}
        value={pushValue(shape)}
        into={into}
        bend={shape.bend}
        held={held}
        crowd={crowd}
        onDrag={setHeld}
        onEnd={(value) => {
          setHeld(null)
          if (value !== null) pushShape(shape.id, value)
        }}
        label="Push"
      />
    </>
  )
}

interface Press {
  grip: SlideGrip
  from: { x: number; y: number }
  /** the house at the press: a drag over a changed one means nothing */
  doc: HouseDoc
  moved: boolean
  /** what the drag shows, which letting go commits */
  next: FreeShape | null
  end: (commit: boolean) => void
}

function SlideBody({ shape }: { shape: Attached }) {
  const doc = useHouse((s) => s.doc)
  const press = useRef<Press | null>(null)
  const [preview, setPreview] = useState<FreeShape | null>(null)
  // The cuts follow the slide (SPEC v10 Q18).
  useEffect(() => void (preview && setCutPreview([preview])), [preview])
  const pose = useMemo(() => shapePose(doc, shape), [doc, shape])
  const solid = useMemo(() => shapeLocalGeometry(shape), [shape])
  useEffect(() => () => solid.dispose(), [solid])
  useEffect(() => () => press.current?.end(false), [])
  useToolKey('Escape', () => {
    if (!press.current) return false
    press.current.end(false)
    return true
  })

  const down = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0 || event.shiftKey) return
    event.stopPropagation()
    press.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    const end = (commit: boolean) => {
      const current = press.current
      if (!current) return
      press.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId)
      if (current.moved) setCutDragging(false)
      setPreview(null)
      const house = useHouse.getState()
      const { next } = current
      if (!commit || !next || house.doc !== current.doc || JSON.stringify(next) === JSON.stringify(house.doc.shapes[shape.id])) return
      house.commit('Move shape', (draft) => void (draft.shapes[shape.id] = structuredClone(next)))
    }
    // On the window, so a release anywhere ends the drag.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    const now = useHouse.getState().doc
    press.current = { grip: slideGrip(now, shape, event.point), from: { x: event.clientX, y: event.clientY }, doc: now, moved: false, next: null, end }
  }

  const move = (event: ThreeEvent<PointerEvent>) => {
    const current = press.current
    if (!current) return
    event.stopPropagation()
    if (!(event.buttons & 1) || useHouse.getState().doc !== current.doc) return current.end(false)
    if (!current.moved) {
      if (Math.hypot(event.clientX - current.from.x, event.clientY - current.from.y) <= clickSlop()) return
      current.moved = true
      setCutDragging(true)
    }
    const next = slid(current.doc, shape, current.grip, event.ray, shapeStep(), current.next?.attach?.offset)
    if (!next) {
      // The one thing refused that is worth saying: a shape pulled away cannot leave the lot.
      useUI.getState().toast(OFF_LOT)
      return
    }
    current.next = next
    setPreview(next)
  }

  return (
    <>
      {/* The shape's own solid, unseen, where the shape is drawn: it takes the press that starts a slide. */}
      <group matrix={pose} matrixAutoUpdate={false}>
        <mesh
          name="shape-slide"
          geometry={solid}
          userData={pickData({ selection: { kind: 'shape', id: shape.id } })}
          onPointerDown={down}
          onPointerMove={move}
          onClick={(event) => event.stopPropagation()}
        >
          <meshBasicMaterial visible={false} />
        </mesh>
      </group>
      {preview ? <ShapeGhost shape={preview} /> : null}
    </>
  )
}

function Handles({ shape, crowd }: { shape: FreeShape; crowd: HandleCrowd }) {
  // A level above the active one is hidden, and its shapes with it.
  if (useLevelPlace(shape.levelId).relation === 'above') return null
  return (
    <>
      {isAttached(shape) ? <SlideBody shape={shape} /> : null}
      {shape.kind === 'prism' ? <PrismPush shape={shape} crowd={crowd} /> : null}
    </>
  )
}

export function WallShapeHandles({ crowd }: { crowd: HandleCrowd }) {
  const id = useUI((s) => (s.selection?.kind === 'shape' ? s.selection.id : undefined))
  const shape = useHouse((s) => (id ? s.doc.shapes[id] : undefined))
  const editing = useEditing()
  const viewing = useUI((s) => s.viewing !== null)
  const unhandled = useIsUnhandled('shape', shape)
  if (!shape || editing || viewing || unhandled) return null
  return <Handles key={shape.id} shape={shape} crowd={crowd} />
}
