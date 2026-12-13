// The tool lines. Every site draws its lines with this Line: drei's Line in WebGL, as before, and in the WebGPU trial
// (ROADMAP B4) a drawing that WebGPURenderer can run, because drei's Line is a GLSL material it cannot draw.
import { Line as DreiLine } from '@react-three/drei'
import { type ComponentProps, lazy, Suspense } from 'react'
import { rendererChoice } from '../renderer'

export type LineProps = ComponentProps<typeof DreiLine>

const WEBGPU = rendererChoice() === 'webgpu'
// Its own chunk: the WebGL page never fetches the WebGPU lines.
const LineGPU = lazy(() => import('./LineGPU').then((module) => ({ default: module.LineGPU })))

/** drei's Line in WebGL, unchanged; in the WebGPU trial, the WebGPU drawing with the same props. */
export function Line(props: LineProps) {
  if (!WEBGPU) return <DreiLine {...props} />
  // Inside its own Suspense, so a line still loading never holds up the rest of the scene.
  return (
    <Suspense fallback={null}>
      <LineGPU {...props} />
    </Suspense>
  )
}
