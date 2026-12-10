// The saved parts list the top bar's Parts button opens (SPEC v12 rule 5): each part with Place and Delete.
import { deletePart, placePart, useParts } from '../features/repeat/parts'

export const NO_PARTS = 'No parts yet. Select something and press Save as part.'

export function PartsPanel({ onClose }: { onClose: () => void }) {
  const parts = useParts((s) => s.parts)
  return (
    <section className="blur-popover parts-popover level-card" aria-label="Parts" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      {parts.length === 0 ? <p className="parts-empty">{NO_PARTS}</p> : null}
      {parts.map((part) => (
        <div key={part.id} className="popover-row">
          <span title={new Date(part.savedAt).toLocaleString()}>{part.name}</span>
          <div className="option-row">
            <button
              type="button"
              className="option-button"
              aria-label={`Place ${part.name}`}
              onClick={() => {
                placePart(part.id)
                onClose()
              }}
            >
              Place
            </button>
            <button type="button" className="option-button" aria-label={`Delete ${part.name}`} onClick={() => deletePart(part.id)}>
              Delete
            </button>
          </div>
        </div>
      ))}
    </section>
  )
}
