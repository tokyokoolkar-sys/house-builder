import { lazy, Suspense, type RefObject } from 'react'
import type { Group } from 'three'
import { useLook } from '../../core/look'
import { Backdrop } from '../Backdrop'
import { Lights } from '../Lights'
import { rendererChoice } from '../renderer'
import { SunSky } from './SunSky'

/** The WebGPU trial's sky (ROADMAP B4), loaded only with ?renderer=webgpu. */
const SunSkyGPU = lazy(() => import('./SunSkyGPU').then((module) => ({ default: module.SunSkyGPU })))

/** Classic's fixed sun and backdrop, exactly as v20 drew them; New's sun and sky in their place (SPEC v21 21c, C7). */
export function Lighting({ content }: { content: RefObject<Group | null> }) {
  const look = useLook()
  if (look === 'new') {
    return rendererChoice() === 'webgpu' ? (
      <Suspense fallback={null}>
        <SunSkyGPU content={content} />
      </Suspense>
    ) : (
      <SunSky content={content} />
    )
  }
  return (
    <>
      <Backdrop />
      <Lights />
    </>
  )
}
