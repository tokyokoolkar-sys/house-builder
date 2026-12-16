// v36 (SPEC v36 rules 7 and 8): a wall side's pattern layer, drawn by PatternFace on the face as the old layers find
// it: from the wall's start, its bottom, its face on that side, `gap` out. Straight walls only (SPEC "Not in v36": a
// curved wall's pattern draws nothing).
import { useMemo } from 'react'
import { bottomOf } from '../../../core/levels'
import { useLook } from '../../../core/look'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, HouseDoc, Side, Wall } from '../../../core/types'
import { arcOf } from '../../walls/arc'
import { patternFaceOf } from '../facadeGeometry'
import { PatternFace } from './PatternFace'
import { wallFaceMatrix } from './patternDraw'

interface PatternLayerProps {
  doc: HouseDoc
  wall: Wall
  side: Side
  layer: Facade
  /** floor-relative: the wall is drawn up to here (cut away, or Plan's cut) */
  cutTop: number
  /** rays hit the layer (its tool is picking) */
  pickable: boolean
  userData: Record<string, unknown>
}

export function PatternLayer({ doc, wall, side, layer, cutTop, pickable, userData }: PatternLayerProps) {
  const look = useLook()
  const facade = useMemo(() => facadeLimits(layer), [layer])
  const face = patternFaceOf(doc, wall)
  const frame = useMemo(() => wallFaceMatrix(wall, side), [wall, side])
  if (arcOf(wall) || !facade.pattern || face.height <= 0) return null
  return (
    <PatternFace
      pattern={facade.pattern}
      length={face.length}
      height={face.height}
      openings={face.openings}
      frame={frame}
      look={look}
      keyPrefix={`facade:${wall.id}:${side}`}
      gap={facade.gap}
      top={cutTop - bottomOf(wall)}
      hit={{ on: pickable, userData }}
    />
  )
}
