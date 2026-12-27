// Finds what is under the pointer, at most once a frame and only when something moved.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Matrix4, Vector2 } from 'three'
import { usePlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { nearMiss } from '../../features/railings/nearMiss'
import { refParams } from '../refMode'
import { setHover } from './hoverStore'
import { pickHit, selectionOf } from './pickMeshes'

export function HoverTracker() {
  const element = useThree((s) => s.gl.domElement)
  const held = useRef(false)
  const outside = useRef(false)
  const last = useRef({ pointer: new Vector2(), camera: new Matrix4(), state: '' as string | null, doc: null as unknown })

  useEffect(() => {
    // Any button down is a drag (or the start of one): nothing is hovered until it is let go.
    const press = (event: Event) => void (held.current = (event as PointerEvent).buttons !== 0)
    const enter = () => void (outside.current = false)
    const leave = () => void (outside.current = true)
    const kinds = ['pointerdown', 'pointerup', 'pointercancel', 'pointermove']
    for (const kind of kinds) window.addEventListener(kind, press, true)
    element.addEventListener('pointermove', enter)
    element.addEventListener('pointerleave', leave)
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, press, true)
      element.removeEventListener('pointermove', enter)
      element.removeEventListener('pointerleave', leave)
      setHover(null)
    }
  }, [element])

  useFrame(({ pointer, camera, raycaster, scene, size: { width, height } }) => {
    const { tool, viewing } = useUI.getState()
    const { doc } = useHouse.getState()
    // (0, 0) exactly is a pointer that has never moved.
    const off = viewing || (tool !== 'select' && tool !== 'paint') || outside.current || held.current || usePlacing.getState().placing || refParams() || (pointer.x === 0 && pointer.y === 0)
    if (off) {
      last.current.state = null
      return setHover(null)
    }
    const seen = last.current
    // The doc, tool, level and cutaway decide what stands under a still pointer.
    const { activeLevelId, cutaway } = useUI.getState()
    const state = `${tool}/${activeLevelId}/${cutaway}`
    if (seen.pointer.equals(pointer) && seen.camera.equals(camera.matrixWorld) && seen.state === state && seen.doc === doc) return
    seen.pointer.copy(pointer)
    seen.camera.copy(camera.matrixWorld)
    seen.state = state
    seen.doc = doc
    raycaster.setFromCamera(pointer, camera)
    const at = { scene, camera, width, height, x: ((pointer.x + 1) / 2) * width, y: ((1 - pointer.y) / 2) * height }
    const hit = pickHit(raycaster, scene, (hits) => nearMiss(hits, at))
    const selection = hit && selectionOf(doc, hit.tag, hit.point)
    setHover(hit && selection ? { selection, tag: hit.tag, part: hit.part, point: hit.point } : null)
  })

  return null
}
