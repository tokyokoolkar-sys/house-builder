// The side arrows of a drawn floor or void (SPEC v9 Q5), whose edges are all straight: one out from the middle of
// each edge, pointing out, a gap clear of it. Pulling one moves that edge parallel to itself (`pullOutline`); while
// it is held the pulled outline shows as a translucent fill, and the release hands it to the owner as one commit.
import { useRef, useState } from 'react'
import { outwardNormal, pullOutline } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { formatPull, pullRule } from '../../scene/pullArrow'
import { useFloorGeometry } from './floorGeometry'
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
  /** metres above the lot where the arrows stand and the pulled outline shows: the top of the shape */
  y: number
  /** the undo step's name, for screen readers */
  label: string
  /** The outline a release asks for, with the one the pull began on: one commit, which the owner makes (and refuses if the shape has changed since). */
  onCommit: (began: readonly Vec2[], nodes: Vec2[]) => void
}

/** Mount it keyed by the shape, so a pull never carries over to another one. */
export function PullArrows({ nodes, y, label, onCommit }: PullArrowsProps) {
  // The outline as pulled while an arrow is held, and the one it was pulled from: the shape may change under
  // the pointer, but the preview and the release both go by the outline the pull began on.
  const [pulled, setPulled] = useState<Vec2[] | null>(null)
  const began = useRef<readonly Vec2[] | null>(null)
  const shown = pulled ?? nodes
  const straight = nodes.map(() => 0)
  // v19: the lot is the doc's; it never changes while an arrow is held.
  const lot = useHouse((s) => s.doc.lot)

  return (
    <>
      {pulled ? <Ghost nodes={pulled} y={y} /> : null}
      {shown.map((a, i) => {
        const b = shown[(i + 1) % shown.length]
        const out = outwardNormal(shown, straight, i)
        return (
          <ArrowHandle
            key={i}
            name={`side:${i}`}
            at={{ x: (a.x + b.x) / 2, y, z: (a.z + b.z) / 2 }}
            direction={{ x: out.x, y: 0, z: out.z }}
            gapPx={HANDLE_GAP_PX}
            value={0}
            rule={pullRule({ lot })}
            format={formatPull}
            label={label}
            onDrag={(distance) => {
              began.current ??= nodes
              const result = pullOutline(began.current, straight, i, distance, { lot })
              if (typeof result === 'string') return result
              setPulled(result.nodes)
            }}
            onEnd={(distance) => {
              const from = began.current
              began.current = null
              setPulled(null)
              if (distance === null || !from) return
              const result = pullOutline(from, straight, i, distance, { lot })
              if (typeof result !== 'string') onCommit(from, result.nodes)
            }}
          />
        )
      })}
    </>
  )
}
