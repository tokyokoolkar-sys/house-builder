// What selected shapes have in build mode because of the knife and its wall: a prism's push arrow (SPEC v10 Q16), and the body
// of an attached one selected alone, which drags along the wall (Q14). Mounted under the select tool.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { SHAPE_SIZE_MAX } from '../../core/constants'
import { pickData } from '../../core/pick'
import { OFF_LOT } from '../../core/pullEdge'
import { shapeStep } from '../../core/snap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { FreeShape, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import type { HandleCrowd } from '../../scene/handleCrowd'
import { commonReach, tidied } from '../../scene/handled'
import { followWall, isAttached, type Attached } from './attach'
import { bendReach } from './bend'
import { setCutDragging, setCutPreview } from './cut/cutStore'
import { riseOf, standsAlong } from './flat'
import { shapeLocalGeometry, shapePose } from './geometry'
import { hasRoom } from './knife/seat'
import { cutIntoOf, pushed, pushRule, pushShape, pushValue, withPush } from './push'
import { PushArrow } from './PushArrow'
import { ShapeGhost } from './ShapeGhost'
import { setShapeDepth } from './shapeRules'
import { slid, slideGrip, type SlideGrip } from './slide'
import { clickSlop } from '../../core/pointer'

const NONE: readonly FreeShape[] = []

/** Of the last of these prisms, for all of them (SPEC v57 rule 26). */
function PrismPush({ prisms, crowd }: { prisms: readonly FreeShape[]; crowd: HandleCrowd }) {
  const doc = useHouse((s) => s.doc)
  // As the push will leave them: a flat one of an older save is wrapped on its curved wall.
  const all = useMemo(() => prisms.map((one) => ({ shape: followWall(doc, one), into: cutIntoOf(doc, followWall(doc, one)) })), [doc, prisms])
  const { shape, into } = all[all.length - 1]
  const value = pushValue(shape)
  const [held, setHeld] = useState<number | null>(null)
  const pose = useMemo(() => shapePose(doc, shape), [doc, shape])
  const centre = useMemo(() => new Vector3(0, shape.size.y / 2, 0).applyMatrix4(pose), [pose, shape.size.y])
  /** Each by as much from its own; one that it makes nothing of is left out, for it stays as it is. */
  const previews = useMemo(() => {
    if (held === null) return NONE
    return all.flatMap(({ shape: one, into: own }) => {
      const result = pushed(tidied(pushValue(one) + held - value), own, one.bend)
      return result ? withPush(one, result) : []
    })
  }, [all, held, value])
  // On its wall a prism's own turn is not all of its pose, so there its way out is read off that.
  const shown = previews.find(({ id }) => id === shape.id) ?? shape
  const out = useMemo(() => (shown.attach ? new Vector3(0, 0, 1).transformDirection(pose) : standsAlong(shown)), [shown, pose])
  // The cuts follow the push as it is held (SPEC v10 Q18).
  useEffect(() => void (previews.length > 0 && setCutPreview(previews)), [previews])
  const ids = prisms.map(({ id }) => id)
  const most = shape.mode === 'cut' ? bendReach(shape.bend).in : bendReach(shape.bend).out
  return (
    <>
      {previews.map((one) => (
        <ShapeGhost key={one.id} shape={one} invalid={!hasRoom(doc, one)} />
      ))}
      <PushArrow
        centre={centre}
        out={out}
        rise={riseOf(shown)}
        value={value}
        into={into}
        reach={commonReach(all.map(({ shape: one, into: own }) => ({ ...pushRule(own, one.bend), value: pushValue(one) })))}
        typed={{ max: Math.min(SHAPE_SIZE_MAX, most), onType: (depth) => void setShapeDepth(ids, depth), several: all.length > 1 }}
        bend={shape.bend}
        held={held}
        crowd={crowd}
        onDrag={setHeld}
        onEnd={(to) => {
          setHeld(null)
          if (to !== null) pushShape(ids, (own) => tidied(own + to - value))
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

/** Mount it keyed by the last of them, whose they are. */
export function WallShapeHandles({ shapes, crowd }: { shapes: readonly FreeShape[]; crowd: HandleCrowd }) {
  const shape = shapes[shapes.length - 1]
  const prisms = useMemo(() => shapes.filter(({ kind }) => kind === 'prism'), [shapes])
  if (useUI((s) => s.viewing !== null)) return null
  return (
    <>
      {/* Several go along by their own drag. */}
      {isAttached(shape) && shapes.length === 1 ? <SlideBody shape={shape} /> : null}
      {shape.kind === 'prism' ? <PrismPush prisms={prisms} crowd={crowd} /> : null}
    </>
  )
}
