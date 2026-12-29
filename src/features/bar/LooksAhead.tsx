// v55 (SPEC v55 rule 39): while the pictures for a selected thing are open, the shaders of each look are made ahead, one look after
// the other, so that picking one is not held up by them (scene/gi/shapesAhead). Each is drawn as a pick would draw it, by the same
// parts, but in a group of its own that is in no scene. Those of what the thing wears now are kept too, for the way back. A Screen's
// picture is drawn ahead as well, which took more time than its shaders.
import { createPortal, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Group, type Mesh } from 'three'
import { useLook } from '../../core/look'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { makesAhead, shadersFor, standInsFor } from '../../scene/gi/shapesAhead'
import { meshesOf } from '../../scene/highlight/pickMeshes'
import { useBar } from './barStore'
import { useBarThing, type BarThing } from './barThing'
import { thingRecord } from './kinds'
import type { AheadRecord } from './kinds/record'

const STRIP_IN_MS = 250

function Ahead({ thing: { id }, ahead }: { thing: BarThing; ahead: AheadRecord }) {
  const { looks } = ahead
  // The house and what is selected as they were when the strip opened: a pick changes the house, and what is made ahead stays the same.
  const [doc] = useState(() => useHouse.getState().doc)
  const [selected] = useState(() => useUI.getState().selected)
  const [group] = useState(() => new Group())
  const scene = useThree((s) => s.scene)
  const newOrClassic = useLook()
  const [late] = useState(() => ahead.late?.(doc, id) ?? null)
  /** whether what the late one wears is drawn: its meshes can only be made with it */
  const [pictured, setPictured] = useState(!late)
  /** what it wears as the strip opens */
  const worn = useRef<Mesh[]>([])
  /** the look in the group; before the first, the strip's own coming in has its frames to itself */
  const [at, setAt] = useState(() => (makesAhead() ? -1 : looks.length))
  useEffect(() => {
    if (!late) return
    let stop = () => {}
    const timer = setTimeout(() => (stop = late.begin(newOrClassic, () => setPictured(true))), STRIP_IN_MS)
    return () => (clearTimeout(timer), stop())
  }, [late, newOrClassic])
  useEffect(() => {
    if (at === looks.length) return
    const now = late && looks[at] === late.look ? late : null
    if (now && !pictured) return
    if (at < 0) {
      const timer = setTimeout(() => setAt(0), STRIP_IN_MS)
      return () => clearTimeout(timer)
    }
    let live = true
    if (at === 0) worn.current = standInsFor(...meshesOf(scene, doc, selected))
    // Last, as they are there until something else is picked.
    shadersFor(now ? now.sorts(newOrClassic) : group, ...(at === looks.length - 1 ? worn.current : []))
      .catch((error: unknown) => console.warn('Making the shaders of a look ahead failed', error))
      .finally(() => {
        if (live) setAt(at + 1)
      })
    return () => {
      live = false
    }
  }, [group, at, looks, scene, doc, selected, late, pictured, newOrClassic])
  return at >= 0 && at < looks.length ? createPortal(ahead.draw(doc, id, looks[at]), group) : null
}

export function LooksAhead() {
  const kind = useBar((s) => (s.strip?.mode === 'change' ? s.strip.kind : null))
  const thing = useBarThing()
  const ahead = thingRecord(thing?.kind)?.pictures?.ahead
  return thing && ahead && thing.kind === kind ? <Ahead key={`${thing.kind}:${thing.id}`} thing={thing} ahead={ahead} /> : null
}
