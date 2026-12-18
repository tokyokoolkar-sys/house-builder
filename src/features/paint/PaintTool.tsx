// The brush in the scene (SPEC v8 Q6-Q8): the fill over the part under the pointer, its name, and
// painting by click or drag. Alt-click picks a part's finish up instead.
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector2, type Object3D } from 'three'
import { COLOR_POP } from '../../core/constants'
import { resolveColor } from '../../core/finishes'
import { usePlacing } from '../../core/groupActions'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { pickHeld, useStickyKeys } from '../../core/stickyKeys'
import type { HouseDoc, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { useHover } from '../../scene/highlight/hoverStore'
import { meshesOf, partGeometry, pickHit } from '../../scene/highlight/pickMeshes'
import { useCutStore } from '../walls/cutStore'
import { isLockedHit, partLabel, targetAt, type Target } from './brush'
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

/**
 * What the pointer's events on the canvas do. Returns the slab edge under a resting pointer: the hover
 * tracker names a slab hit by the room at that point, and an outer edge stands outside every room.
 */
function useBrushPointer(): Target | null {
  const [edge, setEdge] = useState<Target | null>(null)
  const element = useThree((s) => s.gl.domElement)
  const get = useThree((s) => s.get)
  /** where the stroke's pointer last was; null when no stroke is being made */
  const last = useRef<ScreenPoint | null>(null)
  /** whether this stroke has already said the object under it is Locked */
  const warned = useRef(false)
  // Escape gives the stroke up: the rest of the drag paints nothing.
  useToolKey('Escape', () => {
    last.current = null
    dropStroke()
  })
  useEffect(() => {
    const raycaster = new Raycaster()
    const ndc = new Vector2()
    const probe = ({ x, y }: ScreenPoint, report = false): Target | null => {
      const box = element.getBoundingClientRect()
      const { camera, scene } = get()
      ndc.set(((x - box.left) / box.width) * 2 - 1, -((y - box.top) / box.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const hit = pickHit(raycaster, scene)
      if (!hit) return null
      const doc = useHouse.getState().doc
      // A locked object takes no paint (SPEC v14 rule 14); the stroke says so once.
      if (isLockedHit(doc, hit.tag)) {
        if (report && !warned.current) {
          warned.current = true
          useUI.getState().toast('Locked')
        }
        return null
      }
      return targetAt(doc, hit.tag, hit.part, hit.point)
    }
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return
      const at = { x: event.clientX, y: event.clientY }
      if (pickHeld(event)) {
        // Pick turns itself off after one pick (SPEC v20 20c rule 4).
        useStickyKeys.getState().setPick(false)
        return pickUp(probe(at))
      }
      last.current = at
      warned.current = false
      addToStroke(probe(at, true))
    }
    const move = (event: PointerEvent) => {
      if (!last.current) return
      const at = { x: event.clientX, y: event.clientY }
      // The button is no longer down, so the release went unseen: the stroke ends where it was.
      if (!(event.buttons & 1)) return up(event)
      for (const point of samples(last.current, at)) addToStroke(probe(point, true))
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
    const hover = (event: PointerEvent) => {
      const under = event.buttons || usePlacing.getState().placing ? null : probe({ x: event.clientX, y: event.clientY })
      const next = under && 'levelId' in under ? under : null
      // The same level's edge keeps its object, so a move along it re-renders nothing.
      setEdge((was) => (was?.key === next?.key ? was : next))
    }
    const leave = () => setEdge(null)
    element.addEventListener('pointermove', hover)
    element.addEventListener('pointerleave', leave)
    element.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', alt)
    window.addEventListener('keyup', alt)
    return () => {
      element.removeEventListener('pointermove', hover)
      element.removeEventListener('pointerleave', leave)
      element.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', alt)
      window.removeEventListener('keyup', alt)
      cancel()
    }
  }, [element, get])
  return edge
}

/** The meshes that draw any of a level's slabs; partGeometry then takes their edge faces. */
function slabsOf(scene: Object3D, doc: HouseDoc, levelId: Id): Mesh[] {
  const found: Mesh[] = []
  scene.traverseVisible((object) => {
    if (!(object instanceof Mesh)) return
    const tag = pickOf(object)
    if (!tag) return
    const on = 'room' in tag ? tag.room.levelId : tag.selection.kind === 'floor' ? doc.floors[tag.selection.id]?.levelId : undefined
    if (on === levelId) found.push(object)
  })
  return found
}

/** A see-through copy of each target's faces, standing where they stand. */
function Fills({ targets, stroking }: { targets: readonly Target[]; stroking: boolean }) {
  const scene = useThree((s) => s.scene)
  const group = useRef<Group>(null)
  const doc = useHouse((s) => s.doc)
  // v41: with a texture loaded, a stroke shows the colour it paints, the texture's.
  const color = useBrush((s) => s.texture?.color ?? s.color)
  const level = useUI((s) => s.activeLevelId)
  const cutaway = useUI((s) => s.cutaway)
  const cut = useCutStore((s) => s.cut)

  useEffect(() => {
    const into = group.current
    if (!into) return
    if (stroking) strokeFill.color.set(resolveColor(color))
    const fills: Mesh[] = []
    for (const target of targets) {
      const sources = 'selection' in target ? meshesOf(scene, doc, [target.selection]) : slabsOf(scene, doc, target.levelId)
      for (const source of sources) {
        const geometry = partGeometry(source, target.part)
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
  const edge = useBrushPointer()
  const doc = useHouse((s) => s.doc)
  const stroke = useBrush((s) => s.stroke)
  const hover = useHover((s) => s.hover)
  const under = useMemo(() => {
    const target = hover && targetAt(doc, hover.tag, hover.part, hover.point)
    const found = target ?? (edge?.finish.read(doc) ? edge : null)
    return found ? [found] : NONE
  }, [doc, hover, edge])
  const stroking = stroke.length > 0
  const targets = stroking ? stroke : under
  // v41: a part the stroke is passing but leaves out (it takes no texture) is the one named.
  const skipping = useBrush((s) => s.skipping)
  const latest = skipping ?? targets.at(-1)
  const texture = useBrush((s) => s.texture)
  useLabel(latest ? partLabel(doc, latest, { texture }) : '')
  return <Fills targets={targets} stroking={stroking} />
}

/** Mounted always; the brush only while the paint tool is active. */
export function PaintLayer() {
  const active = useUI((s) => s.tool === 'paint')
  return active ? <PaintController /> : null
}
