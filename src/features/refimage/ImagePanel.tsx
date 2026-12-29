// v22 (SPEC v22 22c, I1): the reference picture's panel: choose the storey's picture, then move, turn, fade, lock, hide, scale or remove it. v57
// (SPEC v57 rule 27): it opens out of Display and stands in its place, for Display would lie over the picture.
import { useRef, useState } from 'react'
import { useUI } from '../../core/ui'
import { TopPanel } from '../../hud/TopPanel'
import { isAcceptedType } from './refImage'
import { chooseRefImage, removeRefImage, setRefPlacement, startScale, useRefImage, type RefImage } from './refImageStore'
import './refimage.css'

export function ImagePanel({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const image = useRefImage((s) => s.image)
  const ready = useRefImage((s) => s.ready)
  return (
    <TopPanel label="Reference picture" from="Display">
      <div className="top-head">
        <h2>Reference picture</h2>
        <button type="button" className="option-button" onClick={onBack}>
          Back to Display
        </button>
      </div>
      {image ? <Controls image={image} onClose={onClose} /> : ready ? <Choose /> : <p className="refimage-hint">Loading…</p>}
    </TopPanel>
  )
}

function Choose() {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className="option-button" onClick={() => picker.current?.click()}>
        Choose image
      </button>
      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Cleared so that picking the same file again fires another change.
          event.target.value = ''
          if (!file) return
          if (!isAcceptedType(file.type)) {
            useUI.getState().toast('Only PNG or JPG images')
            return
          }
          void chooseRefImage(file)
        }}
      />
      <p className="refimage-hint">Kept in this browser only, never in the house file.</p>
    </>
  )
}

function Controls({ image, onClose }: { image: RefImage; onClose: () => void }) {
  const p = image.placement
  return (
    <>
      <label className="top-slide">
        <span>Opacity</span>
        <input type="range" aria-label="Opacity" min={0.1} max={1} step={0.05} value={p.opacity} onChange={(event) => setRefPlacement({ opacity: Number(event.target.value) })} />
        <output>{Math.round(p.opacity * 100)}%</output>
      </label>
      <NumberRow label="X (m)" value={p.x} digits={2} disabled={p.locked} onCommit={(x) => setRefPlacement({ x })} />
      <NumberRow label="Z (m)" value={p.z} digits={2} disabled={p.locked} onCommit={(z) => setRefPlacement({ z })} />
      <NumberRow label="Turn (degrees)" value={p.turn} digits={1} disabled={p.locked} onCommit={(turn) => setRefPlacement({ turn })} />
      <label className="top-slide">
        <span>Lock</span>
        <input type="checkbox" aria-label="Lock" checked={p.locked} onChange={(event) => setRefPlacement({ locked: event.target.checked })} />
      </label>
      <label className="top-slide">
        <span>Hide</span>
        <input type="checkbox" aria-label="Hide" checked={p.hidden} onChange={(event) => setRefPlacement({ hidden: event.target.checked })} />
      </label>
      <div className="option-row">
        <button
          type="button"
          className="option-button"
          disabled={p.locked}
          title="Click two points on the plan, then type the real distance between them"
          onClick={() => {
            onClose()
            startScale()
          }}
        >
          Set scale
        </button>
        <button
          type="button"
          className="option-button"
          onClick={() => {
            onClose()
            void removeRefImage()
          }}
        >
          Remove
        </button>
      </div>
    </>
  )
}

/** A number typed in place: committed on Enter or leaving the box, Escape puts the old value back. */
function NumberRow({ label, value, digits, disabled, onCommit }: { label: string; value: number; digits: number; disabled: boolean; onCommit: (value: number) => void }) {
  // What is typed while the box has focus; null while it shows the value.
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)
  return (
    <label className="top-slide">
      <span>{label}</span>
      <input
        type="number"
        aria-label={label}
        step={digits === 1 ? 1 : 0.1}
        disabled={disabled}
        value={draft ?? value.toFixed(digits)}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            cancelled.current = true
            event.currentTarget.blur()
          }
        }}
        onBlur={(event) => {
          const typed = event.target.value
          const keep = cancelled.current
          cancelled.current = false
          setDraft(null)
          if (keep || typed.trim() === '') return
          const next = Number(typed)
          if (Number.isFinite(next) && next.toFixed(digits) !== value.toFixed(digits)) onCommit(next)
        }}
      />
    </label>
  )
}
