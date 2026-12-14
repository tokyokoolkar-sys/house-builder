// v29 DDGI, "Bounced light": the probe volume, loaded only when the renderer is WebGPU, the New look is drawn (not Plan
// or Elevation, which draw Classic) and the setting is On (src/core/bounce.ts; `?ddgi=1` or `?ddgi=0` for a page
// load). Otherwise nothing of it is fetched, and the scene draws exactly as v28.
import { lazy, Suspense, type RefObject } from 'react'
import type { Group } from 'three'
import { useBounce } from '../../core/bounce'
import { useLook } from '../../core/look'
import { rendererChoice } from '../renderer'

const DDGI = lazy(() => import('./DDGI').then((module) => ({ default: module.DDGI })))

/** Read once, when the scene's modules load (the renderer is settled by then, as Scene.tsx relies on). */
const WEBGPU = rendererChoice() === 'webgpu'

export function GIMount({ content }: { content: RefObject<Group | null> }) {
  const look = useLook()
  const bounce = useBounce()
  if (!WEBGPU || look !== 'new' || bounce !== 'on') return null
  return (
    <Suspense fallback={null}>
      <DDGI content={content} />
    </Suspense>
  )
}
