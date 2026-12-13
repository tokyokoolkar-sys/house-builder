import type { RefObject } from 'react'
import type { Group } from 'three'
import { useLook } from '../../core/look'
import { Backdrop } from '../Backdrop'
import { Lights } from '../Lights'
import { SunSky } from './SunSky'

/** Classic's fixed sun and backdrop, exactly as v20 drew them; New's sun and sky in their place (SPEC v21 21c, C7). */
export function Lighting({ content }: { content: RefObject<Group | null> }) {
  const look = useLook()
  if (look === 'new') return <SunSky content={content} />
  return (
    <>
      <Backdrop />
      <Lights />
    </>
  )
}
