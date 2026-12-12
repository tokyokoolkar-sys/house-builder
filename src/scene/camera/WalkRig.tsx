// The Walk camera mode (SPEC v14 rules 9 and 10): the house seen through the walker's eyes. A click on the house
// stands the walker there; then WASD or the arrows walk, the mouse looks (with the pointer locked, or by dragging
// where it cannot be), and on a touch screen the left half is a stick and the right half looks. The walking itself is
// walk/walker.ts; this only feeds it the input and puts the camera at its eyes.
import { useFrame, useStore, type RootStore } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PerspectiveCamera, Quaternion, Vector2, Vector3, type Camera } from 'three'
import { EYE_HEIGHT, STEP_UP } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { setViewSlice, toggleViewRoofs } from '../../features/view/view'
import { heldKeys, startCameraKeys } from '../cameraKeys'
import { notePointerLock, resetPointerLock } from '../walk/pointerLock'
import { pointUnder } from '../walk/pointUnder'
import { standAt, walkStep, walkWorld, type WalkInput } from '../walk/walker'
import { START_WALK, stickKeys, useWalk } from '../walk/walkStore'

/** the walker's field of view, wider than the orbit camera's, as eyes are */
export const WALK_FOV = 70
/** close enough that a wall a body's width away is not cut off */
const WALK_NEAR = 0.05


/** The orbit view as Walk found it, put back on leaving (rule 9). */
interface OrbitView {
  position: Vector3
  quaternion: Quaternion
  target: Vector3 | null
}

type Held = Record<'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight', boolean>
const NO_ARROWS: Held = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false }
const isArrow = (key: string): key is keyof Held => Object.hasOwn(NO_ARROWS, key)

// Same test as isTypingTarget in core/keyboard.ts: keys typed into a field do not walk.
function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as Partial<HTMLElement> | null
  return element?.tagName === 'INPUT' || element?.tagName === 'TEXTAREA' || element?.isContentEditable === true
}

/** The yaw that looks the way the orbit camera looked (from it towards its target), level. */
function facing(view: OrbitView, camera: Camera): number {
  const look = view.target ? view.target.clone().sub(view.position) : camera.getWorldDirection(new Vector3())
  if (Math.hypot(look.x, look.z) < 1e-9) return 0
  // Yaw 0 looks along -z.
  return Math.atan2(-look.x, -look.z)
}

/** Once the next rig's orbit controls appear, they take the target Walk found (rule 9: the orbit view as it was). */
function restoreOrbit(store: RootStore, view: OrbitView): void {
  const { target } = view
  if (!target) return
  const unsubscribe = store.subscribe((state) => {
    const controls = state.controls as { target?: Vector3; update?: () => void } | null
    if (!controls?.target) return
    unsubscribe()
    // Plan and Elevation have cameras of their own; only Orbit takes the view back.
    if (useUI.getState().cameraMode !== 'orbit') return
    controls.target.copy(target)
    state.camera.position.copy(view.position)
    controls.update?.()
  })
}

export function WalkRig() {
  const store = useStore()
  const doc = useHouse((s) => s.doc)
  const world = useMemo(() => walkWorld(doc), [doc])
  const worldRef = useRef(world)
  // Pixels looked since the last frame, from the mouse or a finger.
  const look = useRef({ dx: 0, dy: 0 })
  const arrows = useRef<Held>({ ...NO_ARROWS })
  // Taken while the orbit rig's controls are still the default ones: this rig mounts before they go.
  const [orbit] = useState<OrbitView>(() => {
    const { camera, controls } = store.getState()
    const target = (controls as { target?: Vector3 } | null)?.target
    return { position: camera.position.clone(), quaternion: camera.quaternion.clone(), target: target ? target.clone() : null }
  })

  useEffect(() => {
    worldRef.current = world
  }, [world])

  // Every level whole and the roofs on (rule 9), a walker's lens; all put back on leaving.
  useLayoutEffect(() => {
    useWalk.setState({ ...START_WALK })
    resetPointerLock()
    if (useUI.getState().viewing) {
      setViewSlice(useHouse.getState().doc.levels.at(-1)!.id)
      if (!useUI.getState().viewing?.roofs) toggleViewRoofs()
    }
    const camera = store.getState().camera
    const lens = camera instanceof PerspectiveCamera ? { fov: camera.fov, near: camera.near } : null
    if (camera instanceof PerspectiveCamera) {
      camera.fov = WALK_FOV
      camera.near = WALK_NEAR
      camera.updateProjectionMatrix()
    }
    return () => {
      camera.rotation.order = 'XYZ'
      camera.position.copy(orbit.position)
      camera.quaternion.copy(orbit.quaternion)
      if (lens && camera instanceof PerspectiveCamera) {
        camera.fov = lens.fov
        camera.near = lens.near
        camera.updateProjectionMatrix()
      }
      useWalk.setState({ ...START_WALK })
      resetPointerLock()
      restoreOrbit(store, orbit)
    }
  }, [store, orbit])

  useEffect(() => {
    // The app's test renders this in node, which has no page to listen to.
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    const canvas = store.getState().gl.domElement
    const stopKeys = startCameraKeys()
    const fingers = new Map<number, { stick: boolean; x: number; y: number }>()
    let lastPointer = 'mouse'

    const lock = () => {
      const { locked, dragLook } = useWalk.getState()
      if (locked || dragLook) return
      if (typeof canvas.requestPointerLock !== 'function') return useWalk.setState({ dragLook: true })
      try {
        const asked = canvas.requestPointerLock() as unknown
        if (asked instanceof Promise) asked.catch(() => useWalk.setState({ dragLook: true }))
      } catch {
        useWalk.setState({ dragLook: true })
      }
    }

    const stand = (event: MouseEvent) => {
      const { camera, scene } = store.getState()
      const rect = canvas.getBoundingClientRect()
      const at = new Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      const hit = pointUnder(camera, scene, at)
      if (!hit) return
      // The surface at the point the click reached, not one over it: a click on a ground floor stands on that floor.
      const walker = standAt(worldRef.current, { x: hit.x, z: hit.z }, hit.y + STEP_UP)
      if (!walker) return
      useWalk.setState({ walker: { ...walker, yaw: facing(orbit, camera) } })
      if (lastPointer !== 'touch') lock()
    }

    const onClick = (event: MouseEvent) => {
      if (event.button !== 0) return
      if (!useWalk.getState().walker) stand(event)
      else if (lastPointer !== 'touch') lock()
    }

    const onPointerDown = (event: PointerEvent) => {
      lastPointer = event.pointerType
      if (!useWalk.getState().walker) return
      const at = { stick: false, x: event.clientX, y: event.clientY }
      if (event.pointerType === 'touch') {
        const rect = canvas.getBoundingClientRect()
        const left = event.clientX - rect.left < rect.width / 2
        if (left && !useWalk.getState().stick) {
          at.stick = true
          useWalk.setState({ stick: { from: { x: at.x, y: at.y }, at: { x: at.x, y: at.y } } })
        }
      } else {
        const { dragLook, locked } = useWalk.getState()
        if (event.button !== 0 || !dragLook || locked) return
      }
      fingers.set(event.pointerId, at)
      canvas.setPointerCapture?.(event.pointerId)
    }

    const onPointerMove = (event: PointerEvent) => {
      const finger = fingers.get(event.pointerId)
      if (!finger) return
      if (finger.stick) {
        const stick = useWalk.getState().stick
        if (stick) useWalk.setState({ stick: { ...stick, at: { x: event.clientX, y: event.clientY } } })
        return
      }
      look.current.dx += event.clientX - finger.x
      look.current.dy += event.clientY - finger.y
      finger.x = event.clientX
      finger.y = event.clientY
    }

    const onPointerUp = (event: PointerEvent) => {
      const finger = fingers.get(event.pointerId)
      if (!finger) return
      fingers.delete(event.pointerId)
      if (finger.stick) useWalk.setState({ stick: null })
    }

    const onMouseMove = (event: MouseEvent) => {
      if (!useWalk.getState().locked) return
      look.current.dx += event.movementX
      look.current.dy += event.movementY
    }

    // The browser frees the pointer on Esc by itself; the keyboard is told when, so that Esc frees and a second leaves.
    const onLockChange = () => {
      const locked = document.pointerLockElement === canvas
      notePointerLock(locked)
      useWalk.setState({ locked })
    }
    const onLockError = () => useWalk.setState({ dragLook: true })

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isArrow(event.key) || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return
      // The page must not scroll while the arrows walk.
      event.preventDefault()
      arrows.current[event.key] = true
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (isArrow(event.key)) arrows.current[event.key] = false
    }
    const onBlur = () => (arrows.current = { ...NO_ARROWS })

    canvas.addEventListener('click', onClick)
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('pointerlockchange', onLockChange)
    document.addEventListener('pointerlockerror', onLockError)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      canvas.removeEventListener('click', onClick)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('pointerlockchange', onLockChange)
      document.removeEventListener('pointerlockerror', onLockError)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      stopKeys()
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    }
  }, [store, orbit])

  useFrame(({ camera }, delta) => {
    const walker = useWalk.getState().walker
    if (!walker) return
    const keys = heldKeys()
    const held = arrows.current
    const stick = stickKeys(useWalk.getState().stick)
    const input: WalkInput = {
      forward: keys.w || held.ArrowUp || stick.forward,
      back: keys.s || held.ArrowDown || stick.back,
      left: keys.a || held.ArrowLeft || stick.left,
      right: keys.d || held.ArrowRight || stick.right,
      run: keys.shift,
      look: { ...look.current },
    }
    look.current = { dx: 0, dy: 0 }
    const next = walkStep(world, walker, input, delta)
    useWalk.setState({ walker: next })
    camera.position.set(next.position.x, next.position.y + EYE_HEIGHT, next.position.z)
    camera.rotation.set(next.pitch, next.yaw, 0, 'YXZ')
  })

  return null
}
