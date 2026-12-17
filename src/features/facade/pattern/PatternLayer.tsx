// v36 (SPEC v36 rules 7 and 8): a wall side's pattern layer, drawn by PatternFace on the face as the old layers find
// it: from the wall's start, its bottom, its face on that side, `gap` out. v38 (SPEC v38 rules 8 and 9): a curved wall's
// face is laid out along its line and each copy stood flat on it (wallFaceBend); a straight wall's is drawn as in v36.
import { useMemo } from 'react'
import { bottomOf } from '../../../core/levels'
import { useLook } from '../../../core/look'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, HouseDoc, Side, Wall } from '../../../core/types'
import { patternFaceOf } from '../facadeGeometry'
import { wrapDrawOf } from '../wrap/wrapLayout'
import { PatternFace } from './PatternFace'
import { wallFaceMatrix } from './patternDraw'
import { wallBendFrame, wallFaceBend } from './wallBend'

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
  const frame = useMemo(() => (bend ? wallBendFrame(side) : wallFaceMatrix(wall, side)), [bend, wall, side])
  const top = cutTop - bottomOf(wall)
  // v38 (SPEC v38 rule 13): a face in a wrap draws its stretch of the wrap's one layout, on its own line.
  const wrapped = layer.wrap ? wrapDrawOf(doc, wall.id, side, top) : null
  if (wrapped) {
    const { layout, draw } = wrapped
    if (draw.window.x1 - draw.window.x0 <= 0 || layout.face.height <= 0) return null
    return (
      <PatternFace
        pattern={layout.layer.pattern}
        length={layout.face.length}
        start={layout.face.start}
        height={layout.face.height}
        openings={layout.face.openings}
        frame={draw.frame}
        bend={draw.bend ?? undefined}
        look={look}
        keyPrefix={`facade:${wall.id}:${side}`}
        gap={layout.layer.gap}
        top={top}
        hit={{ on: pickable, userData }}
        window={draw.window}
        drawn={draw.drawn}
      />
    )
  }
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
      top={top}
      hit={{ on: pickable, userData }}
    />
  )
}
