// v57 (SPEC v57 rule 12): which side of the drawn line a new wall stands on, in the head of its strip.
import { DRAW_ON, useWallSettings, type DrawOn } from '../walls/wallSettings'

const NAMES: Record<DrawOn, string> = { centre: 'Middle', left: 'Left', right: 'Right' }

export function DrawnOn() {
  const drawOn = useWallSettings((s) => s.drawOn)
  return (
    <div className="strip-buttons" role="group" aria-label="The wall stands on the drawn line, or beside it">
      {DRAW_ON.map((on) => (
        <button key={on} type="button" className="strip-button" aria-pressed={on === drawOn} onClick={() => useWallSettings.setState({ drawOn: on })}>
          {NAMES[on]}
        </button>
      ))}
    </div>
  )
}
