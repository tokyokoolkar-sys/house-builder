import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { guardTouch } from './fingerGuards'

/** Mounts guardTouch on the canvas's wrapper, in every mode (Walk and View too: a long press opens no menu there). */
export function TouchGuard() {
  const canvas = useThree((s) => s.gl.domElement)
  // R3F listens on the wrapper it is connected to.
  const wrapper = useThree((s) => (s.events.connected as HTMLElement | undefined) ?? s.gl.domElement)
  useEffect(() => {
    // The app's test renders this in node, with no page to listen to.
    if (typeof wrapper?.addEventListener !== 'function') return
    return guardTouch(wrapper, canvas)
  }, [wrapper, canvas])
  return null
}
