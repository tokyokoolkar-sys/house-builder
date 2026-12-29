// v57 (SPEC v57 rules 16 and 26): the size arrows of a selected piece or plant: its width at both sides, its depth at its front and its
// height on its top, or at the foot of what hangs from the ceiling. Of several they stand at the one selected last, and a pull
// changes all by as much. Only the sizes its kind may change (SPEC v18 rule 4).
import { useMemo } from 'react'
import { isLocked, isHidden } from '../../core/lockFlags'
import { levelBase, levelHeight } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Furniture } from '../../core/types'
import { useUI } from '../../core/ui'
import { isFollowing } from '../../core/visibility'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS, type Point3 } from '../../scene/arrowMath'
import { useHandleCrowd } from '../../scene/handleCrowd'
import { sizeText } from '../../scene/typedSize'
import { hangsFromCeiling, sizeEditable, sizeLimits } from './furnitureKinds'
import { drawnHeight, furnitureLift, furniturePoint, pendantDrop } from './furniturePose'
import { litCentre } from './geometry/kinds'
import { endSizing, growsAboutMiddle, roomToSize, sizeAt, sizePieces, typeSize, useFurnitureSizing, WAY, type PulledSide } from './furnitureSizing'

/**
 * Which stay where two come too close (SPEC v55 rule 32). The width's go first: from straight above the height's is a dot in the middle
 * of the piece. The front's goes last: seen from before the piece it points at the eye.
 */
const RANK: Record<PulledSide, number> = { right: 3, left: 2, height: 1, front: 0 }
const SIDES: readonly PulledSide[] = ['right', 'left', 'front', 'height']
const WORDS = { width: 'Width', depth: 'Depth', height: 'Height' }
/** the card's: a typed size is rounded to a centimetre */
const TYPED_STEP = 0.01

function Arrows({ pieces }: { pieces: readonly Furniture[] }) {
  const last = pieces[pieces.length - 1]
  // While an arrow is held they stand where the piece is drawn.
  const drawn = useFurnitureSizing((s) => s.sized?.[last.id]) ?? last
  const foot = useHouse((s) => levelBase(s.doc, last.levelId) + furnitureLift(s.doc, drawn))
  const tall = useHouse((s) => drawnHeight(s.doc, drawn))
  /** v26: what its level leaves a pendant, which hangs no lower than it is drawn */
  const drop = useHouse((s) => (last.kind === 'pendant' ? pendantDrop(Infinity, levelHeight(s.doc, last.levelId)) : Infinity))
  // A lamp's sides are its shade's; what lights under its own foot, as a ceiling light does, has them in its middle like any piece.
  const lit = litCentre({ ...drawn, height: tall })?.y ?? 0
  const waist = foot + (lit > 0 ? lit : tall / 2)
  const crowd = useHandleCrowd()
  const hangs = hangsFromCeiling(last.kind)

  return SIDES.map((side) => {
    const size = sizeAt(side)
    const sizable = pieces.filter((piece) => sizeEditable(piece.kind, size))
    if (!sizable.includes(last)) return null
    const upright = side === 'height'
    const value = upright ? Math.min(last.height, drop) : last[size]
    const { less, more } = roomToSize(sizable, size)
    const [min, max] = sizeLimits(last.kind, size)
    const place = (): { at: Point3; direction: Point3 } => {
      if (upright) return { at: { x: drawn.at.x, y: hangs ? foot : foot + tall, z: drawn.at.z }, direction: { x: 0, y: hangs ? -1 : 1, z: 0 } }
      const way = WAY[side]
      const edge = furniturePoint(drawn, { x: (way.x * drawn.width) / 2, z: (way.z * drawn.depth) / 2 })
      const out = furniturePoint({ at: { x: 0, z: 0 }, rotationDeg: drawn.rotationDeg }, way)
      return { at: { x: edge.x, y: waist, z: edge.z }, direction: { x: out.x, y: 0, z: out.z } }
    }
    return (
      <ArrowHandle
        key={side}
        name={`furniture-${side}`}
        crowd={crowd}
        rank={RANK[side]}
        {...place()}
        value={value}
        valueAt={!upright && growsAboutMiddle(last.kind) ? (along, start) => start + 2 * along : undefined}
        rule={{ min: last[size] + less, max: Math.min(last[size] + more, upright ? drop : Infinity), ...METRE_STEPS }}
        format={sizeText}
        number={{
          word: WORDS[size],
          rule: { min, max: Math.min(max, upright ? drop : Infinity), step: TYPED_STEP },
          onType: (typed) => typeSize(pieces.map(({ id }) => id), side, typed),
        }}
        onDrag={(next) => sizePieces(sizable, side, next - last[size])}
        onEnd={(next) => endSizing(next !== null)}
        label={`Change ${size}`}
      />
    )
  })
}

/** Mounted under the select tool only: for one piece of the active level, or several pieces and nothing else. */
export function FurnitureArrows() {
  const selected = useUI((s) => s.selected)
  const doc = useHouse((s) => s.doc)
  const activeId = useUI((s) => s.activeLevelId)
  const pieces = useMemo(() => {
    if (selected.length === 0 || selected.some(({ kind }) => kind !== 'furniture')) return null
    const all = selected.map(({ id }) => doc.furniture[id])
    const last = all[all.length - 1]
    if (!last || last.levelId !== activeId) return null
    const free = all.filter((piece): piece is Furniture => piece !== undefined && !isHidden(doc, 'furniture', piece) && !isLocked(doc, 'furniture', piece) && !isFollowing(piece))
    return free.includes(last) ? free : null
  }, [selected, doc, activeId])
  return pieces ? <Arrows key={pieces.map(({ id }) => id).join()} pieces={pieces} /> : null
}
