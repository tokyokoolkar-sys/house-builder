// v37 prototype (?bar): keeps the selection bar beside the selected object as the camera moves (DECISIONS v37 round 2
// Q7). The object's box is found again only after a change (the scene walk is not cheap); every frame only its eight
// corners are put on screen, and the bar is moved through its style, with no render.
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Box3, Vector3, type Camera } from 'three'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { meshesOf } from '../../scene/highlight/pickMeshes'
import { barElement } from './barStore'
import { barPlace, type ScreenRect } from './barPlace'

/** frames the box is found again for after a change: meshes are rebuilt a frame or two after the house changes */
const SETTLE_FRAMES = 3
/** and every this many frames anyway, for what changes with no house change (a cutaway, a level shown) */
const REFRESH_FRAMES = 30

const corner = new Vector3()
const inView = new Vector3()

/** The box on screen in CSS pixels, or null when it is empty or any corner is behind the camera. */
function screenRect(box: Box3, camera: Camera, size: { width: number; height: number; left: number; top: number }): ScreenRect | null {
  if (box.isEmpty()) return null
  const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
    if (inView.copy(corner).applyMatrix4(camera.matrixWorldInverse).z > 0) return null
    corner.project(camera)
    const x = size.left + ((corner.x + 1) / 2) * size.width
    const y = size.top + ((1 - corner.y) / 2) * size.height
    rect.left = Math.min(rect.left, x)
    rect.right = Math.max(rect.right, x)
    rect.top = Math.min(rect.top, y)
    rect.bottom = Math.max(rect.bottom, y)
  }
  return rect
}

/** The top bar's bottom and the tool bar's top, where the bar must stay between. */
function limits(height: number): { ceiling: number; floor: number } {
  const top = document.querySelector('.cluster')?.getBoundingClientRect()
  const tools = document.querySelector('.toolbar')?.getBoundingClientRect()
  return { ceiling: top ? top.bottom : 0, floor: tools ? tools.top : height }
}

export function BarTracker() {
  const box = useRef(new Box3())
  const settle = useRef(SETTLE_FRAMES)
  const frame = useRef(0)
  const bounds = useRef({ ceiling: 0, floor: 0 })
  const last = useRef('')
  const placed = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const again = () => {
      settle.current = SETTLE_FRAMES
    }
    const offHouse = useHouse.subscribe((state, previous) => state.doc !== previous.doc && again())
    const offUI = useUI.subscribe((state, previous) => state.selection !== previous.selection && again())
    return () => {
      offHouse()
      offUI()
    }
  }, [])

  useFrame(({ scene, camera, size }) => {
    const element = barElement()
    if (!element) return
    // A bar just shown (or shown anew) has no place yet, and its object's box is found first.
    if (element !== placed.current) {
      placed.current = element
      last.current = ''
      settle.current = SETTLE_FRAMES
    }
    frame.current += 1
    if (settle.current > 0 || frame.current % REFRESH_FRAMES === 0) {
      settle.current = Math.max(0, settle.current - 1)
      const { selection } = useUI.getState()
      box.current.makeEmpty()
      if (selection) for (const mesh of meshesOf(scene, useHouse.getState().doc, [selection])) box.current.expandByObject(mesh)
      bounds.current = limits(window.innerHeight)
    }
    const place = barPlace({
      target: screenRect(box.current, camera, size),
      bar: { width: element.offsetWidth, height: element.offsetHeight },
      view: { width: window.innerWidth, height: window.innerHeight },
      ...bounds.current,
    })
    const key = `${place.x},${place.y},${place.spot}`
    if (key === last.current) return
    last.current = key
    element.style.transform = `translate3d(${place.x}px, ${place.y}px, 0)`
    element.dataset.spot = place.spot
  })
  return null
}
