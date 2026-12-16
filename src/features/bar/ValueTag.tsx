// v37 prototype (?bar): a size shown on the object, which a click turns into a box to type in (DECISIONS v37 round 1
// Q2). Enter or leaving the box applies it through the same rules as the arrow or the card; Escape puts it back.
import { Html } from '@react-three/drei'
import { useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react'
import './bar.css'

export interface TypedValue {
  /** what the size is, for screen readers: "Height" */
  name: string
  /** the short word before the value: "H", "W", "Sill" */
  caption: string
  value: number
  format: (value: number) => string
  /** the bare number the box starts with, in the label's unit; left out, the value to three places */
  draftOf?: (value: number) => string
  /** the value typed text asks for, or null when it is no size */
  parse: (text: string) => number | null
  /** applies the value; the rules it goes through say why with a toast when they refuse it */
  commit: (value: number) => void
  /** values offered as one press while typing (a wall's 10, 15, 20 and 30 cm) */
  picks?: readonly number[]
}

// The tag sits in the canvas's own box: a press on it must not reach the scene (a click there deselects).
const stop = (event: SyntheticEvent) => event.stopPropagation()
const plain = (value: number) => String(Number(value.toFixed(3)))

export function ValueTag({ typed, position = [0, 0, 0] }: { typed: TypedValue; position?: [number, number, number] }) {
  const [draft, setDraft] = useState<string | null>(null)
  // Set once the box is done with, so the blur that follows an Enter or a pick applies nothing twice.
  const settled = useRef(false)
  const open = () => {
    settled.current = false
    setDraft((typed.draftOf ?? plain)(typed.value))
  }
  const apply = (value: number | null) => {
    settled.current = true
    setDraft(null)
    if (value !== null && value !== typed.value) typed.commit(value)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation()
    if (event.key === 'Enter') apply(typed.parse(event.currentTarget.value))
    if (event.key === 'Escape') {
      settled.current = true
      setDraft(null)
    }
  }
  return (
    <Html position={position} center zIndexRange={[0, 0]}>
      <div className="value-tag" onPointerDown={stop} onPointerUp={stop} onClick={stop} onDoubleClick={stop} onContextMenu={stop}>
        {draft === null ? (
          <button type="button" className="value-tag-show" title={`${typed.name}: click to type`} aria-label={`${typed.name} ${typed.format(typed.value)}, type a new one`} onClick={open}>
            <span className="value-tag-caption">{typed.caption}</span>
            {typed.format(typed.value)}
          </button>
        ) : (
          <>
            <input
              type="text"
              inputMode="decimal"
              aria-label={typed.name}
              className="value-tag-input"
              value={draft}
              autoFocus
              // At once: the box mounts holding the bare number, and keys typed straight after the click must replace it
              // (a select a frame later left "1.6" in front of them, and "1.61.5" applied nothing).
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onBlur={(event) => {
                if (!settled.current) apply(typed.parse(event.currentTarget.value))
              }}
            />
            {typed.picks ? (
              <div className="value-tag-picks">
                {typed.picks.map((pick) => (
                  <button
                    key={pick}
                    type="button"
                    aria-pressed={Math.abs(pick - typed.value) < 1e-9}
                    // Kept from taking the focus, so the box's blur does not apply the draft first.
                    onPointerDown={(event) => event.preventDefault()}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => apply(pick)}
                  >
                    {typed.format(pick)}
                  </button>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </Html>
  )
}
