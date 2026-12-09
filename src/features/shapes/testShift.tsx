// For tests: mounted beside the scene, every pointer move the test rig sends arrives with Shift held.
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'

export function HoldShift() {
  const get = useThree((s) => s.get)
  useEffect(() => {
    const handlers = get().events.handlers!
    const move = handlers.onPointerMove
    handlers.onPointerMove = (event) => move(Object.assign(event, { shiftKey: true }))
    return () => void (handlers.onPointerMove = move)
  }, [get])
  return null
}
