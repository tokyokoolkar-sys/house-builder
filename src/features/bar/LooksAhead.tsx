// v55 (SPEC v55 rule 39): while the pictures for a selected thing are open, the shaders of each look are made ahead, one look after
// the other, so that picking one is not held up by them (scene/gi/shapesAhead). Each is drawn as a pick would draw it, by the same
// parts, but in a group of its own that is in no scene. Those of what the thing wears now are kept too, for the way back.
import { createPortal, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Group, type Mesh } from 'three'
import { stairRise } from '../../core/levels'
import { STYLE_COLOURS, styledRailing, styledStair, styledVoid } from '../../core/stairStyles'
import { useHouse } from '../../core/store'
import type { HouseDoc, Railing, StairStyle } from '../../core/types'
import { houseView } from '../../core/view'
import { makesAhead, shadersFor, standInsFor } from '../../scene/gi/shapesAhead'
import { meshesOf } from '../../scene/highlight/pickMeshes'
import { surfaceMaterial } from '../finishes/materials'
import { solidOutlines } from '../railings/railingBody'
import { isStyle, withLook } from '../railings/railingLook'
import { solidBodyGeometry } from '../railings/solidBodyGeometry'
import { StyledPlacedRailing, StyledStairParts, StyledVoidRailing } from '../stairStyles/StyledStair'
import { Railing as VoidRailing } from '../voids/RailingMeshes'
import { useBar } from './barStore'
import { useBarThing, type BarThing } from './barThing'

const STYLES = Object.keys(STYLE_COLOURS) as StairStyle[]
/**
 * The Plain looks with a sort of mesh that no style has; most are drawn with what the styles are. A Screen has one too, but its
 * pattern is cut long after it is asked for, so there is nothing yet to make it from.
 */
const PLAIN = { stair: [], railing: ['plain-solid'], void: ['plain'] } as const
type Look = StairStyle | (typeof PLAIN)[BarThing['kind']][number]
const STRIP_IN_MS = 250

/** A solid railing's body, as RailingMeshes makes it. */
function Solid({ doc, railing }: { doc: HouseDoc; railing: Railing }) {
  const geometry = useMemo(() => solidBodyGeometry(solidOutlines(houseView(doc), railing), railing.height), [doc, railing])
  return <mesh geometry={geometry} material={surfaceMaterial('trim', railing.finish)} receiveShadow />
}

/** The thing in this look; nothing for one the house has no record of (a copy in a repeat). */
function inLook(doc: HouseDoc, { kind, id }: BarThing, look: Look) {
  if (kind === 'stair') {
    const stair = doc.stairs[id]
    return stair && stair.kind !== 'spiral' && isStyle(look) ? <StyledStairParts stair={{ ...styledStair(stair, look), style: look }} height={stairRise(doc, stair)} look="solid" pickable={false} /> : null
  }
  if (kind === 'railing') {
    const railing = doc.railings[id]
    if (!railing || look === 'plain') return null
    if (look === 'plain-solid') return <Solid doc={doc} railing={withLook(railing, look)} />
    return <StyledPlacedRailing railing={styledRailing(railing, look)} style={look} pickable={false} />
  }
  const shape = doc.voids[id]
  if (!shape) return null
  if (!isStyle(look)) return <VoidRailing shape={styledVoid(shape, undefined)} pickable={false} />
  return <StyledVoidRailing shape={styledVoid(shape, look)} style={look} pickable={false} />
}

function Ahead({ thing }: { thing: BarThing }) {
  // The house as it was when the strip opened: a pick changes it, and what is made ahead stays the same.
  const [doc] = useState(() => useHouse.getState().doc)
  const [group] = useState(() => new Group())
  const scene = useThree((s) => s.scene)
  const [looks] = useState<readonly Look[]>(() => [...STYLES, ...PLAIN[thing.kind]])
  /** what it wears as the strip opens */
  const worn = useRef<Mesh[]>([])
  /** the look in the group; before the first, the strip's own coming in has its frames to itself */
  const [at, setAt] = useState(() => (makesAhead() ? -1 : looks.length))
  useEffect(() => {
    if (at === looks.length) return
    if (at < 0) {
      const timer = setTimeout(() => setAt(0), STRIP_IN_MS)
      return () => clearTimeout(timer)
    }
    let live = true
    if (at === 0) worn.current = standInsFor(...meshesOf(scene, doc, [{ kind: thing.kind, id: thing.id }]))
    // Last, as they are there until something else is picked.
    shadersFor(group, ...(at === looks.length - 1 ? worn.current : []))
      .catch((error: unknown) => console.warn('Making the shaders of a look ahead failed', error))
      .finally(() => {
        if (live) setAt(at + 1)
      })
    return () => {
      live = false
    }
  }, [group, at, looks, scene, doc, thing.kind, thing.id])
  return at >= 0 && at < looks.length ? createPortal(inLook(doc, thing, looks[at]), group) : null
}

export function LooksAhead() {
  const kind = useBar((s) => (s.strip?.mode === 'change' ? s.strip.kind : null))
  const thing = useBarThing()
  return thing && thing.kind === kind ? <Ahead key={`${thing.kind}:${thing.id}`} thing={thing} /> : null
}
