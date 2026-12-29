// v57 (SPEC v57 rule 24): Join and Break apart, in the bar of several shapes (SPEC v16 rules 16 and 18).
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { breakApart, joinSelected } from '../shapes/join/joinActions'
import { breakableJoin, expandJoins, joinBlock, shapesSelected } from '../shapes/join/joins'

/** Join for two or more shapes, greyed with its reason where they cannot; Break apart for all that are one join and nothing else. */
export function Joins() {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  const { shapes, block, joined } = useMemo(() => {
    const found = shapesSelected(doc, expandJoins(doc, selected))
    return { shapes: found?.length ?? 0, block: found ? joinBlock(doc, found) : null, joined: breakableJoin(doc, selected) !== null }
  }, [doc, selected])
  if (shapes < 2) return null
  return (
    <>
      <button type="button" className="bar-button" disabled={block !== null} title={block ?? 'Join these shapes into one solid'} onClick={() => void joinSelected()}>
        Join
      </button>
      {joined ? (
        <button type="button" className="bar-button" title="Make each its own shape again" onClick={() => void breakApart()}>
          Break apart
        </button>
      ) : null}
    </>
  )
}
