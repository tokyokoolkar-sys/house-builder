// v48 (SPEC v48 rules 4, 5, 10): the card rows of following. On a source's card, "Add along it" (v57; "Follow" before; a button per pair, greyed
// with its reason when the follower would draw nothing) and "Followed by" (its followers, each a press away; one that
// draws nothing says why and can be removed). On a follower's part, "Follows: Floor" with its pair's settings,
// "Select source" and "Unlink".
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { Follower, FollowPair, Id, Side } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { derive, DOES_NOT_FIT } from './derive'
import { follow, followProblem, removeFollower, selectFollower, selectSource, setFollow, unlink } from './followEdit'
import { followersOf } from './links'
import { useFollowerOf } from './useFollower'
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
  'room-roof': [],
  'room-floor': [],
}

const SOURCE_LABEL: Record<SourceKind, string> = { wall: 'Wall', floor: 'Floor', roof: 'Roof', room: 'Room' }

const metres = (value: number) => `${value.toFixed(2)} m`

/** Of a source: a button per pair it offers (rule 4). */
export function FollowRow({ kind, id }: { kind: SourceKind; id: Id }) {
  const doc = useHouse((s) => s.doc)
  const offered = useMemo(() => PAIRS_OF[kind].filter((pair) => BUILT.has(pair)).map((pair) => ({ pair, problem: followProblem(doc, pair, id) })), [doc, id, kind])
  if (offered.length === 0) return null
  return (
    <OptionGroup label="Add along it">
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
  const follower = useFollowerOf(kind, id)
  if (!follower) return null
  return (
    <>
      <OptionGroup label={`Follows: ${SOURCE_LABEL[PAIRS[follower.pair].source]}`}>
        <Waiting follower={follower} />
        <OptionButton selected={false} onClick={() => selectSource(follower.id)}>
          Select source
        </OptionButton>
        <OptionButton selected={false} onClick={() => unlink(follower.id)}>
          Unlink
        </OptionButton>
      </OptionGroup>
      <WallSettings follower={follower} />
      <FollowNumbers follower={follower} />
    </>
  )
}

/** v49 (round 2 Q1): why a room follower keeps its last shape (its room is open); nothing while it follows. */
function Waiting({ follower }: { follower: Follower }) {
  const reason = useHouse((s) => {
    const made = derive(s.doc, follower)
    return made.hold ? (made.reason ?? null) : null
  })
  return reason ? <p className="follow-note">{reason}: it keeps this shape until the room closes again</p> : null
}

const SIDES: readonly [Side, string][] = [
  ['left', 'Side A'],
  ['right', 'Side B'],
]

/** Rule 14: a wall follower's Side and Along, and a canopy's Style (Shed greyed off one straight wall, rule 16). */
function WallSettings({ follower }: { follower: Follower }) {
  const shedFits = useHouse((s) => {
    if (follower.pair !== 'wall-roof') return false
    const made = derive(s.doc, { ...follower, style: 'shed' })
    return made.parts.length === 1 && 'style' in made.parts[0] && made.parts[0].style === 'shed'
  })
  if (!('side' in follower)) return null
  return (
    <>
      <OptionGroup label="Side">
        {SIDES.map(([side, label]) => (
          <OptionButton key={side} selected={follower.side === side} onClick={() => setFollow(follower.id, 'Side', { side })}>
            {label}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Along">
        <OptionButton selected={follower.run !== true} onClick={() => setFollow(follower.id, 'Along', { run: undefined })}>
          This wall
        </OptionButton>
        <OptionButton selected={follower.run === true} onClick={() => setFollow(follower.id, 'Along', { run: true })}>
          Whole run
        </OptionButton>
      </OptionGroup>
      {follower.pair === 'wall-roof' ? (
        <OptionGroup label="Style">
          <OptionButton selected={follower.style !== 'shed'} onClick={() => setFollow(follower.id, 'Style', { style: undefined })}>
            Flat
          </OptionButton>
          <OptionButton
            selected={follower.style === 'shed'}
            disabled={!shedFits}
            title={shedFits ? undefined : 'Needs one straight wall'}
            onClick={() => setFollow(follower.id, 'Style', { style: 'shed' })}
          >
            Shed
          </OptionButton>
        </OptionGroup>
      ) : null}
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
