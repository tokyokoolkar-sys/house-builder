// v36 (SPEC v36 rules 7 and 8): a wall side's pattern layer, drawn by PatternFace on the face as the old layers find
// it: from the wall's start, its bottom, its face on that side, `gap` out. v38 (SPEC v38 rules 8 and 9): a curved wall's
// face is laid out along its line and each copy stood flat on it (wallFaceBend); a straight wall's is drawn as in v36.
import { useMemo } from 'react'
import { Matrix4 } from 'three'
import { bottomOf } from '../../../core/levels'
import { useLook } from '../../../core/look'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, HouseDoc, Side, Wall } from '../../../core/types'
import { patternFaceOf } from '../facadeGeometry'
import { PatternFace } from './PatternFace'
import { wallFaceMatrix } from './patternDraw'
import { wallFaceBend } from './wallBend'

/** A bent face's copies are placed in the level's space by their bend: its group stands still. */
const STILL = new Matrix4()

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
  const face = patternFaceOf(doc, wall, side, facade.gap)
  const bend = useMemo(() => wallFaceBend(wall, side, facade.gap, bottomOf(wall)), [wall, side, facade.gap])
  const frame = useMemo(() => (bend ? STILL : wallFaceMatrix(wall, side)), [bend, wall, side])
  if (!facade.pattern || face.height <= 0 || face.length <= 0) return null
  return (
    <PatternFace
      pattern={facade.pattern}
      length={face.length}
      height={face.height}
      openings={face.openings}
      frame={frame}
      bend={bend ?? undefined}
      look={look}
      keyPrefix={`facade:${wall.id}:${side}`}
      gap={facade.gap}
      top={cutTop - bottomOf(wall)}
      hit={{ on: pickable, userData }}
    />
  )
}
