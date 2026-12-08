// Nothing in the scene can be picked while viewing: R3F's pointer events are off as a whole, which
// covers objects, handles, arrows and the ground. The camera listens to the page itself, so it still works.
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { useUI } from '../../core/ui'

export function ViewLock() {
  const setEvents = useThree((s) => s.setEvents)
  const viewing = useUI((s) => s.viewing !== null)
  useEffect(() => setEvents({ enabled: !viewing }), [setEvents, viewing])
  return null
}
