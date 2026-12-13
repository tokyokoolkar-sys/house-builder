// The Walk camera mode (SPEC v14 rules 9 and 10): the house seen through the walker's eyes. A click on the house
// stands the walker there; then WASD or the arrows walk, the mouse looks (with the pointer locked, or by dragging
// where it cannot be), and on a touch screen the left half is a stick and the right half looks. The walking itself is
// walk/walker.ts; this only feeds it the input and puts the camera at its eyes.
import { useFrame, useStore } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PerspectiveCamera, Quaternion, Vector2, Vector3, type Camera } from 'three'
import { EYE_HEIGHT, STEP_UP } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { setViewSlice, toggleViewRoofs } from '../../features/view/view'
import { heldKeys, startCameraKeys } from '../cameraKeys'
import { notePointerLock, resetPointerLock } from '../walk/pointerLock'
import { pointUnder } from '../walk/pointUnder'
import { useStreetFar } from './streetFar'
import { keepOrbit, restoreOrbit, type KeptOrbit } from './orthoRig'
import { standAt, walkStep, walkWorld, type WalkInput } from '../walk/walker'
import { START_WALK, stickKeys, useWalk } from '../walk/walkStore'

/** the walker's field of view, wider than the orbit camera's, as eyes are */
export const WALK_FOV = 70
/** close enough that a wall a body's width away is not cut off */
const WALK_NEAR = 0.05


/** The camera as Walk found it (the orbit camera, wherever the mode before left it), put back on leaving. */
interface Found {
  position: Vector3
  quaternion: Quaternion
  /** the orbit view kept when Orbit was last left: Walk faces the way it looked, and leaving to Orbit gives it back */
  orbit: KeptOrbit | null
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
function facing(found: Found, camera: Camera): number {
  const look = found.orbit ? found.orbit.target.clone().sub(found.orbit.position) : camera.getWorldDirection(new Vector3())
  if (Math.hypot(look.x, look.z) < 1e-9) return 0
  // Yaw 0 looks along -z.
  return Math.atan2(-look.x, -look.z)
}

export function WalkRig() {
  const store = useStore()
  // v23: Walk may look down the street too.
  useStreetFar()
  const doc = useHouse((s) => s.doc)
  const world = useMemo(() => walkWorld(doc), [doc])
  const worldRef = useRef(world)
  // Pixels looked since the last frame, from the mouse or a finger.
  const look = useRef({ dx: 0, dy: 0 })
  const arrows = useRef<Held>({ ...NO_ARROWS })
  // Taken at the first render: from Orbit its controls are still the default ones then (keepOrbit keeps that view);
  // from Plan, the orbit view kept when Orbit was left stays as it is.
  const [orbit] = useState<Found>(() => {
    const state = store.getState()
    return { position: state.camera.position.clone(), quaternion: state.camera.quaternion.clone(), orbit: keepOrbit(state) }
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
      // Leaving to Orbit gives back the orbit view kept when Orbit was last left; Plan gives back its own (orthoRig).
      if (useUI.getState().cameraMode === 'orbit') restoreOrbit(store)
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
