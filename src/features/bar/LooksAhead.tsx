// v55 (SPEC v55 rule 39): while the pictures for a selected thing are open, the shaders of each style are made ahead, one style after
// the other, so that picking one is not held up by them (scene/gi/shapesAhead). Each is drawn as a pick would draw it, by the same
// parts, but in a group of its own that is in no scene.
import { createPortal } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { Group } from 'three'
import { stairRise } from '../../core/levels'
import { STYLE_COLOURS, styledRailing, styledStair, styledVoid } from '../../core/stairStyles'
import { useHouse } from '../../core/store'
import type { HouseDoc, StairStyle } from '../../core/types'
import { makesAhead, shadersFor } from '../../scene/gi/shapesAhead'
import { StyledPlacedRailing, StyledStairParts, StyledVoidRailing } from '../stairStyles/StyledStair'
import { useBar } from './barStore'
import { useBarThing, type BarThing } from './barThing'

const STYLES = Object.keys(STYLE_COLOURS) as StairStyle[]
const STRIP_IN_MS = 250

/** The thing in this style; nothing for one the house has no record of (a copy in a repeat). */
function inStyle(doc: HouseDoc, { kind, id }: BarThing, style: StairStyle) {
  if (kind === 'stair') {
    const stair = doc.stairs[id]
    return stair && stair.kind !== 'spiral' ? <StyledStairParts stair={{ ...styledStair(stair, style), style }} height={stairRise(doc, stair)} look="solid" pickable={false} /> : null
  }
  if (kind === 'railing') {
    const railing = doc.railings[id]
    return railing ? <StyledPlacedRailing railing={styledRailing(railing, style)} style={style} pickable={false} /> : null
  }
  const shape = doc.voids[id]
  return shape ? <StyledVoidRailing shape={styledVoid(shape, style)} style={style} pickable={false} /> : null
}

function Ahead({ thing }: { thing: BarThing }) {
  // The house as it was when the strip opened: a pick changes it, and what is made ahead stays the same.
  const [doc] = useState(() => useHouse.getState().doc)
  const [group] = useState(() => new Group())
  /** the style in the group; before the first, the strip's own coming in has its frames to itself */
  const [at, setAt] = useState(() => (makesAhead() ? -1 : STYLES.length))
  useEffect(() => {
    if (at === STYLES.length) return
    if (at < 0) {
      const timer = setTimeout(() => setAt(0), STRIP_IN_MS)
      return () => clearTimeout(timer)
    }
    let live = true
    shadersFor(group)
      .catch((error: unknown) => console.warn('Making the shaders of a style ahead failed', error))
      .finally(() => {
        if (live) setAt(at + 1)
      })
    return () => {
      live = false
    }
  }, [group, at])
  return at >= 0 && at < STYLES.length ? createPortal(inStyle(doc, thing, STYLES[at]), group) : null
}

export function LooksAhead() {
  const kind = useBar((s) => (s.strip?.mode === 'change' ? s.strip.kind : null))
  const thing = useBarThing()
  return thing && thing.kind === kind ? <Ahead key={`${thing.kind}:${thing.id}`} thing={thing} /> : null
}
