// v29 DDGI (dev only): the probe volume, loaded only when the renderer is WebGPU, the address has `ddgi=1` and the New
// look is drawn. Otherwise nothing of it is fetched, and the scene draws exactly as v28.
import { lazy, Suspense, type RefObject } from 'react'
import type { Group } from 'three'
import { useLook } from '../../core/look'
import { rendererChoice } from '../renderer'
import { ddgiRequested } from './ddgiFlag'

const DDGI = lazy(() => import('./DDGI').then((module) => ({ default: module.DDGI })))

/** Read once, when the scene's modules load (the renderer is settled by then, as Scene.tsx relies on). */
const WANTED = rendererChoice() === 'webgpu' && ddgiRequested()

export function GIMount({ content }: { content: RefObject<Group | null> }) {
  const look = useLook()
  if (!WANTED || look !== 'new') return null
  return (
    <Suspense fallback={null}>
      <DDGI content={content} />
    </Suspense>
  )
}
