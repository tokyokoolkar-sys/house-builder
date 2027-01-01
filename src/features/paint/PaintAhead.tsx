// v57 (SPEC v57 rule 56): what Paint lays over a surface, worked out from its points alone, and the finish it leaves there, for their
// shaders to be made before they first show (bar/HandsAhead).
import { useState } from 'react'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { TrimFinish } from '../../core/types'
import { screenMaterial } from '../facade/screenMaterial'
import { Textured, Worn } from '../finishes/FinishesAhead'
import { useBrush } from './brushStore'
import { hoverFill, strokeFill } from './paintFill'

const FLAT = new Float32Array(9)

export function PaintAhead() {
  return [hoverFill, strokeFill].map((material) => (
    <mesh key={material.uuid} material={material}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[FLAT, 3]} />
      </bufferGeometry>
    </mesh>
  ))
}

/** A perforated screen, which has a material of its own. */
function ScreenAhead({ finish }: { finish: TrimFinish }) {
  const [material] = useState(() => screenMaterial(finish, 1, 1, 1))
  return (
    <mesh material={material}>
      <boxGeometry />
    </mesh>
  )
}

/** With what the brush has on it, on all that it goes on; "Colour only" leaves each part the finish it has. */
export function BrushAhead() {
  const { family, kind, color, colourOnly, texture } = useBrush()
  const worn = { family, finish: { kind, color } }
  // A texture goes on whatever kind a part has, and looks the same on all of them.
  if (texture)
    return (
      <>
        <PaintAhead />
        {[{}, { doubleSided: true }, { copies: true }, { copies: true, stands: false }].map((on, i) => (
          <Textured key={i} family="trim" finish={{ kind: DEFAULT_FINISH.steel().kind, color: texture.color, texture }} stands {...on} />
        ))}
      </>
    )
  return (
    <>
      <PaintAhead />
      {colourOnly ? null : <Worn {...worn} stands />}
      {/* a roof's ends, which are seen from both sides */}
      {!colourOnly && family === 'wall' ? <Worn {...worn} doubleSided stands /> : null}
      {/* a railing's bars, and what stands before a wall, on which no shadow is drawn */}
      {!colourOnly && family === 'trim' ? [true, false].map((shaded) => <Worn key={String(shaded)} {...worn} copies stands={shaded} />) : null}
      {!colourOnly && family === 'trim' ? <ScreenAhead finish={worn.finish as TrimFinish} /> : null}
    </>
  )
}
