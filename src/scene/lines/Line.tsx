// The tool lines. Every site draws its lines with this Line: drei's Line in WebGL, as before, and on WebGPU (ROADMAP B4)
// a drawing that WebGPURenderer can run, because drei's Line is a GLSL material it cannot draw.
import { Line as DreiLine } from '@react-three/drei'
import { type ComponentProps, lazy, Suspense } from 'react'
import { rendererChoice } from '../renderer'

export type LineProps = ComponentProps<typeof DreiLine>

const WEBGPU = rendererChoice() === 'webgpu'
// Its own chunk: the WebGL page never fetches the WebGPU lines. On WebGPU it is fetched as soon as this module loads and
// then drawn directly: a lazy component suspends on its first render even when loaded, and React holds a revealed
// Suspense back about 0.3 s, which delayed the page's first tool line by that much (v28, measured).
let loaded: typeof import('./LineGPU').LineGPU | null = null
const loadLineGPU = () =>
  import('./LineGPU').then((module) => {
    loaded = module.LineGPU
    return { default: module.LineGPU }
  })
const lineGPUChunk = WEBGPU ? loadLineGPU() : null
const LineGPU = lazy(() => lineGPUChunk ?? loadLineGPU())

/** drei's Line in WebGL, unchanged; on WebGPU, the WebGPU drawing with the same props. */
export function Line(props: LineProps) {
  if (!WEBGPU) return <DreiLine {...props} />
  const Loaded = loaded
  if (Loaded) return <Loaded {...props} />
  // Inside its own Suspense, so a line still loading never holds up the rest of the scene.
  return (
    <Suspense fallback={null}>
      <LineGPU {...props} />
    </Suspense>
  )
}
