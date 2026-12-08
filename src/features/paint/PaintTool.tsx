// The brush in the scene (SPEC v8 Q6-Q8): the fill over the part under the pointer, its name, and
// painting by click or drag. Alt-click picks a part's finish up instead.
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector2 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { resolveColor } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useHover } from '../../scene/highlight/hoverStore'
import { meshesOf, partGeometry, pickHit } from '../../scene/highlight/pickMeshes'
import { useCutStore } from '../walls/cutStore'
import { partLabel, targetAt, type Target } from './brush'
import { useBrush } from './brushStore'
import { addToStroke, dropStroke, endStroke, pickUp, samples, type ScreenPoint } from './stroke'
import './paint.css'

/** Lies on the surface it covers: pulled toward the camera, never written to depth. */
const overlay = (color: string) =>
  new MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    side: DoubleSide,
    toneMapped: false,
  })
const hoverFill = overlay(COLOR_POP)
/** while a stroke is made, what it has passed over shows in the colour it is about to get */
const strokeFill = overlay(COLOR_POP)
const noRaycast = () => {}

/** What the pointer's events on the canvas do. */
function useBrushPointer() {
  const element = useThree((s) => s.gl.domElement)
  const get = useThree((s) => s.get)
  /** where the stroke's pointer last was; null when no stroke is being made */
  const last = useRef<ScreenPoint | null>(null)
  // Escape gives the stroke up: the rest of the drag paints nothing.
  useToolKey('Escape', () => {
    last.current = null
    dropStroke()
  })
  useEffect(() => {
    const raycaster = new Raycaster()
    const ndc = new Vector2()
    const probe = ({ x, y }: ScreenPoint): Target | null => {
      const box = element.getBoundingClientRect()
      const { camera, scene } = get()
      ndc.set(((x - box.left) / box.width) * 2 - 1, -((y - box.top) / box.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const hit = pickHit(raycaster, scene)
      return hit && targetAt(useHouse.getState().doc, hit.tag, hit.part, hit.point)
    }
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return
      const at = { x: event.clientX, y: event.clientY }
      if (event.altKey) return pickUp(probe(at))
      last.current = at
      addToStroke(probe(at))
    }
    const move = (event: PointerEvent) => {
      if (!last.current) return
      const at = { x: event.clientX, y: event.clientY }
      // The button is no longer down, so the release went unseen: the stroke ends where it was.
      if (!(event.buttons & 1)) return up(event)
      for (const point of samples(last.current, at)) addToStroke(probe(point))
      last.current = at
    }
    const up = (event: PointerEvent) => {
      if (!last.current || (event.type === 'pointerup' && event.button !== 0)) return
      last.current = null
      endStroke()
    }
    const cancel = () => {
      last.current = null
      dropStroke()
    }
    // A lone Alt would hand the keyboard to the browser's menu.
    const alt = (event: KeyboardEvent) => event.key === 'Alt' && event.preventDefault()
    element.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', alt)
    window.addEventListener('keyup', alt)
    return () => {
      element.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', alt)
      window.removeEventListener('keyup', alt)
      cancel()
    }
  }, [element, get])
}

/** A see-through copy of each target's faces, standing where they stand. */
function Fills({ targets, stroking }: { targets: readonly Target[]; stroking: boolean }) {
  const scene = useThree((s) => s.scene)
  const group = useRef<Group>(null)
  const doc = useHouse((s) => s.doc)
  const color = useBrush((s) => s.color)
  const level = useUI((s) => s.activeLevelId)
  const cutaway = useUI((s) => s.cutaway)
  const cut = useCutStore((s) => s.cut)

  useEffect(() => {
    const into = group.current
    if (!into) return
    if (stroking) strokeFill.color.set(resolveColor(color))
    const fills: Mesh[] = []
    for (const { selection, part } of targets) {
      for (const source of meshesOf(scene, doc, [selection])) {
        const geometry = partGeometry(source, part)
        if (!geometry) continue
        source.updateWorldMatrix(true, false)
        const fill = new Mesh(geometry, stroking ? strokeFill : hoverFill)
        fill.matrixAutoUpdate = false
        fill.matrix.copy(source.matrixWorld)
        fill.raycast = noRaycast
        fill.renderOrder = 1
        fills.push(fill)
      }
    }
    if (fills.length) into.add(...fills)
    return () => {
      for (const fill of fills) {
        into.remove(fill)
        fill.geometry.dispose()
      }
    }
  }, [scene, doc, targets, stroking, color, level, cutaway, cut])

  return <group ref={group} name="paint-fill" />
}

/** A plain element by the pointer: the scene holds no DOM of its own. */
function useLabel(text: string) {
  const label = useRef<HTMLDivElement | null>(null)
  const at = useRef({ x: 0, y: 0 })
  useEffect(() => {
    if (typeof document === 'undefined') return
    const element = document.body.appendChild(document.createElement('div'))
    element.className = 'paint-label'
    element.hidden = true
    label.current = element
    const follow = (event: PointerEvent) => {
      at.current = { x: event.clientX, y: event.clientY }
      element.style.left = `${event.clientX}px`
      element.style.top = `${event.clientY}px`
    }
    window.addEventListener('pointermove', follow, true)
    return () => {
      window.removeEventListener('pointermove', follow, true)
      element.remove()
    }
  }, [])
  useEffect(() => {
    const element = label.current
    if (!element) return
    element.textContent = text
    element.hidden = !text
    element.style.left = `${at.current.x}px`
    element.style.top = `${at.current.y}px`
  }, [text])
}

const NONE: readonly Target[] = []

function PaintController() {
  useBrushPointer()
  const doc = useHouse((s) => s.doc)
  const stroke = useBrush((s) => s.stroke)
  const hover = useHover((s) => s.hover)
  const under = useMemo(() => {
    const target = hover && targetAt(doc, hover.tag, hover.part, hover.point)
    return target ? [target] : NONE
  }, [doc, hover])
  const stroking = stroke.length > 0
  const targets = stroking ? stroke : under
  const latest = targets.at(-1)
  useLabel(latest ? partLabel(doc, latest) : '')
  return <Fills targets={targets} stroking={stroking} />
}

/** Mounted always; the brush only while the paint tool is active. */
export function PaintLayer() {
  const active = useUI((s) => s.tool === 'paint')
  return active ? <PaintController /> : null
}
