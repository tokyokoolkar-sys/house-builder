// The WebGPU drawing of a tool line (ROADMAP B4). It mirrors drei's Line with three's node material, because drei's
// material is GLSL, which WebGPURenderer cannot draw. Loaded only through Line.tsx and only when WebGPU is the renderer.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { Line2 } from 'three/examples/jsm/lines/webgpu/Line2.js'
import { Line2NodeMaterial } from 'three/webgpu'
import type { LineProps } from './Line'
import { linePositions } from './linePositions'

export function LineGPU({
  points,
  color = 0xffffff,
  lineWidth,
  linewidth,
  dashed,
  // No tool line in the app uses these, so they are not drawn here.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  vertexColors,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  segments,
  ...rest
}: LineProps) {
  // One material per line, as drei keeps one per Line.
  const [material] = useState(() => new Line2NodeMaterial())
  const geometry = useMemo(() => {
    const geom = new LineGeometry()
    geom.setPositions(linePositions(points))
    return geom
  }, [points])
  const line2 = useMemo(() => new Line2(geometry, material), [geometry, material])
  // Dashes are measured along the line, so the distances are worked out again whenever the points change.
  useLayoutEffect(() => {
    line2.computeLineDistances()
  }, [line2])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])
  return (
    <primitive object={line2} {...rest}>
      <primitive object={geometry} attach="geometry" />
      <primitive
        object={material}
        attach="material"
        color={color}
        linewidth={linewidth ?? lineWidth ?? 1}
        dashed={Boolean(dashed)}
        transparent={false}
        {...rest}
      />
    </primitive>
  )
}
