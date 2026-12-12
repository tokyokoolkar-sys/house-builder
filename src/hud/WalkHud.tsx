// Walk's few words and the touch stick (SPEC v14 rule 9): the hint until the walker stands, a line of keys until the
// pointer is locked, and a ring under a finger holding the left half of the screen.
import { useLastPointer } from '../core/pointer'
import { useUI } from '../core/ui'
import { STICK_REACH, useWalk } from '../scene/walk/walkStore'

const KNOB = 18

export const STAND_HINT = 'Click a floor to stand there'
/** v20 rule 10: the same words for a finger. A finger on the left half holds the stick (walk), on the right it looks. */
export const STAND_HINT_TOUCH = 'Tap a floor to stand there'
export const WALK_HINT_TOUCH = 'Drag on the left to walk, on the right to look · Esc or the View button to leave'

export function WalkHud() {
  const walking = useUI((s) => s.cameraMode === 'walk' && s.viewing !== null)
  const standing = useWalk((s) => s.walker !== null)
  const locked = useWalk((s) => s.locked)
  const dragLook = useWalk((s) => s.dragLook)
  const stick = useWalk((s) => s.stick)
  const finger = useLastPointer((s) => s.kind === 'touch')
  if (!walking) return null
  const line = finger
    ? standing
      ? WALK_HINT_TOUCH
      : STAND_HINT_TOUCH
    : !standing
      ? STAND_HINT
      : locked
        ? null
        : `${dragLook ? 'Drag' : 'Click'} to look around · WASD or arrows to walk · Shift to run · Esc to leave`
  return (
    <>
      {line ? (
        <div
          className="glass"
          role="status"
          style={{
            position: 'absolute',
            top: 76,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '8px 14px',
            borderRadius: 12,
            fontSize: 14,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          {line}
        </div>
      ) : null}
      {stick ? (
        <div aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}>
          <div
            style={{
              position: 'absolute',
              left: stick.from.x - STICK_REACH,
              top: stick.from.y - STICK_REACH,
              width: STICK_REACH * 2,
              height: STICK_REACH * 2,
              borderRadius: '50%',
              border: '2px solid rgb(255 255 255 / 0.8)',
              background: 'rgb(36 27 19 / 0.12)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: stick.at.x - KNOB / 2,
              top: stick.at.y - KNOB / 2,
              width: KNOB,
              height: KNOB,
              borderRadius: '50%',
              background: 'rgb(255 255 255 / 0.9)',
            }}
          />
        </div>
      ) : null}
    </>
  )
}
