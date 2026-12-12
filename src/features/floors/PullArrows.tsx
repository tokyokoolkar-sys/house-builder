// The side arrows of a drawn floor or void (SPEC v9 Q5), whose edges are all straight: one out from the middle of
// each edge, pointing out, a gap clear of it. Pulling one moves that edge parallel to itself (`pullOutline`); while
// it is held the pulled outline shows as a translucent fill, and the release hands it to the owner as one commit.
import { useRef, useState } from 'react'
import { OFF_LOT, outwardNormal, pullOutline } from '../../core/pullEdge'
import type { HasLot } from '../../core/lot'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { formatPull, pullRule } from '../../scene/pullArrow'
import { edgeOf, sampleOutline } from '../roofs/outline'
import { arcLength, pointAt } from '../walls/arc'
import { useFloorGeometry } from './floorGeometry'
import { curvesOnLot } from './floorOutline'
import { previewMaterial } from './materials'

/** drawn a hair above the shape's top, as a dragged point's fill is, so the two do not fight */
const GHOST_LIFT = 0.003
const noRaycast = () => null

/** The outline as pulled, translucent over the shape that is still there. */
function Ghost({ nodes, y }: { nodes: readonly Vec2[]; y: number }) {
  const geometry = useFloorGeometry(nodes, y + GHOST_LIFT)
  return <mesh geometry={geometry} material={previewMaterial(false)} raycast={noRaycast} />
}

interface PullArrowsProps {
  /** the outline as stored */
  nodes: readonly Vec2[]
  /** v19: a floor's bulges, one per edge, kept through the pull as a roof's are (core/pullEdge); absent: all straight */
  bulges?: readonly number[]
  /** metres above the lot where the arrows stand and the pulled outline shows: the top of the shape */
  y: number
  /** the undo step's name, for screen readers */
  label: string
  /** The outline a release asks for, with the one the pull began on: one commit, which the owner makes (and refuses if the shape has changed since). */
  onCommit: (began: readonly Vec2[], nodes: Vec2[], bulges: number[]) => void
}

/** `pullOutline`, with a curved edge's curve held to the lot too (v19), not just the pulled edge's ends. */
function pulledOutline(from: { nodes: readonly Vec2[]; bulges: readonly number[] }, index: number, distance: number, lot: HasLot['lot']) {
  const result = pullOutline(from.nodes, from.bulges, index, distance, { lot })
  if (typeof result === 'string' || result.bulges.every((b) => b === 0) || curvesOnLot({ lot }, result)) return result
  return OFF_LOT
}

/** Mount it keyed by the shape, so a pull never carries over to another one. */
export function PullArrows({ nodes, bulges, y, label, onCommit }: PullArrowsProps) {
  // The outline as pulled while an arrow is held, and the one it was pulled from: the shape may change under
  // the pointer, but the preview and the release both go by the outline the pull began on.
  const [pulled, setPulled] = useState<{ nodes: Vec2[]; bulges: number[] } | null>(null)
  const began = useRef<{ nodes: readonly Vec2[]; bulges: readonly number[] } | null>(null)
  const bends = nodes.map((_, i) => bulges?.[i] ?? 0)
  const shown = pulled ?? { nodes, bulges: bends }
  // v19: the lot is the doc's; it never changes while an arrow is held.
  const lot = useHouse((s) => s.doc.lot)

  return (
    <>
      {pulled ? <Ghost nodes={pulled.bulges.some((b) => b !== 0) ? sampleOutline(pulled.nodes, pulled.bulges) : pulled.nodes} y={y} /> : null}
      {shown.nodes.map((_, i) => {
        // On an arc's middle, which shares the chord's normal (pullEdge `outwardNormal`).
        const edge = edgeOf(shown.nodes, shown.bulges, i)
        const middle = edge.bulge === 0 ? { x: (edge.a.x + edge.b.x) / 2, z: (edge.a.z + edge.b.z) / 2 } : pointAt(edge, arcLength(edge) / 2)
        const out = outwardNormal(shown.nodes, shown.bulges, i)
        return (
          <ArrowHandle
            key={i}
            name={`side:${i}`}
            at={{ x: middle.x, y, z: middle.z }}
            direction={{ x: out.x, y: 0, z: out.z }}
            gapPx={HANDLE_GAP_PX}
            value={0}
            rule={pullRule({ lot })}
            format={formatPull}
            label={label}
            onDrag={(distance) => {
              began.current ??= { nodes, bulges: bends }
              const result = pulledOutline(began.current, i, distance, lot)
              if (typeof result === 'string') return result
              setPulled(result)
            }}
            onEnd={(distance) => {
              const from = began.current
              began.current = null
              setPulled(null)
              if (distance === null || !from) return
              const result = pulledOutline(from, i, distance, lot)
              if (typeof result !== 'string') onCommit(from.nodes, result.nodes, result.bulges)
            }}
          />
        )
      })}
    </>
  )
}
