// v48 (SPEC v48 rules 4, 5, 10): the card rows of following. On a source's card, "Follow" (a button per pair, greyed
// with its reason when the follower would draw nothing) and "Followed by" (its followers, each a press away; one that
// draws nothing says why and can be removed). On a follower's part, "Follows: Floor" with its pair's settings,
// "Select source" and "Unlink".
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { Follower, FollowPair, Id } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { derive, DOES_NOT_FIT } from './derive'
import { follow, followProblem, removeFollower, selectFollower, selectSource, setFollow, unlink } from './followEdit'
import { followersOf, partRecords } from './links'
import { BUILT, FOLLOW_BOUNDS, PAIRS, PAIRS_OF, type FollowBound, type PartKind, type SourceKind } from './pairs'
import './follow.css'

/** Each pair's numbers in its "Follows" group, metres. */
const NUMBERS: Readonly<Record<FollowPair, readonly { key: string; label: string; bound: FollowBound; step: number }[]>> = {
  'floor-floor': [{ key: 'inset', label: 'Inset', bound: 'inset', step: 0.05 }],
  'wall-floor': [{ key: 'width', label: 'Width', bound: 'width', step: 0.1 }],
  'wall-roof': [{ key: 'depth', label: 'Depth', bound: 'depth', step: 0.1 }],
  'wall-columns': [
    { key: 'setOut', label: 'Set out', bound: 'setOut', step: 0.05 },
    { key: 'spacing', label: 'Spacing', bound: 'spacing', step: 0.1 },
  ],
  'wall-facade': [{ key: 'setOut', label: 'Set out', bound: 'setOut', step: 0.05 }],
  'floor-roof': [],
  'floor-columns': [
    { key: 'setIn', label: 'Set in', bound: 'setIn', step: 0.05 },
    { key: 'spacing', label: 'Spacing', bound: 'spacing', step: 0.1 },
  ],
  'floor-facade': [{ key: 'setIn', label: 'Set in', bound: 'setIn', step: 0.05 }],
  'roof-columns': [
    { key: 'setIn', label: 'Set in', bound: 'setIn', step: 0.05 },
    { key: 'spacing', label: 'Spacing', bound: 'spacing', step: 0.1 },
  ],
  'roof-facade': [{ key: 'depth', label: 'Depth', bound: 'hangDepth', step: 0.1 }],
}

const SOURCE_LABEL: Record<SourceKind, string> = { wall: 'Wall', floor: 'Floor', roof: 'Roof' }

const metres = (value: number) => `${value.toFixed(2)} m`

/** On a source's card: a button per pair it offers (rule 4). */
export function FollowRow({ kind, id }: { kind: SourceKind; id: Id }) {
  const doc = useHouse((s) => s.doc)
  const offered = useMemo(() => PAIRS_OF[kind].filter((pair) => BUILT.has(pair)).map((pair) => ({ pair, problem: followProblem(doc, pair, id) })), [doc, id, kind])
  if (offered.length === 0) return null
  return (
    <OptionGroup label="Follow">
      {offered.map(({ pair, problem }) => (
        <OptionButton key={pair} selected={false} disabled={problem !== null} title={problem ?? undefined} onClick={() => follow(pair, id)}>
          {PAIRS[pair].label}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}

/** On a source's card: its followers (rule 10). */
export function FollowedBy({ id }: { id: Id }) {
  const doc = useHouse((s) => s.doc)
  const followers = followersOf(doc, id)
  if (followers.length === 0) return null
  return (
    <OptionGroup label="Followed by">
      {followers.map((follower) => {
        const made = derive(doc, follower)
        if (made.parts.length > 0)
          return (
            <OptionButton key={follower.id} selected={false} onClick={() => selectFollower(follower.id)}>
              {PAIRS[follower.pair].label}
            </OptionButton>
          )
        return (
          <div key={follower.id} className="follow-empty">
            <p className="follow-note">
              {PAIRS[follower.pair].label}: {made.reason ?? DOES_NOT_FIT}
            </p>
            <OptionButton selected={false} onClick={() => removeFollower(follower.id)}>
              Remove
            </OptionButton>
          </div>
        )
      })}
    </OptionGroup>
  )
}

/** On a follower's part: what it follows, its pair's settings, and the way back to an ordinary part (rules 5, 7). */
export function FollowsGroup({ kind, id }: { kind: PartKind; id: Id }) {
  const follower = useHouse((s) => {
    const records = partRecords(s.doc, kind)
    const name = Object.hasOwn(records, id) ? records[id].follower : undefined
    return name !== undefined ? s.doc.followers?.[name] : undefined
  })
  if (!follower) return null
  return (
    <>
      <OptionGroup label={`Follows: ${SOURCE_LABEL[PAIRS[follower.pair].source]}`}>
        <OptionButton selected={false} onClick={() => selectSource(follower.id)}>
          Select source
        </OptionButton>
        <OptionButton selected={false} onClick={() => unlink(follower.id)}>
          Unlink
        </OptionButton>
      </OptionGroup>
      <FollowNumbers follower={follower} />
    </>
  )
}

function FollowNumbers({ follower }: { follower: Follower }) {
  const values = follower as unknown as Record<string, number>
  return (
    <>
      {NUMBERS[follower.pair].map(({ key, label, bound, step }) => {
        const [min, max] = FOLLOW_BOUNDS[bound]
        return (
          <OptionGroup key={key} label={label}>
            <NumberField label={label} value={values[key]} rule={{ min, max, step }} format={metres} onCommit={(value) => setFollow(follower.id, label, { [key]: value } as Partial<Follower>)} />
          </OptionGroup>
        )
      })}
    </>
  )
}
