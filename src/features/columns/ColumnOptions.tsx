// The column cards: the tool's card sets what the tool places; a selected column's card edits that column.
import { COLUMN_SECTIONS } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { ColumnSection, Id } from '../../core/types'
import { useUI, type ColumnSettings } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { stepColumnHeight, stepColumnWidth } from './columnRules'
import './columns.css'

const SECTION_LABELS: Record<ColumnSection, string> = { square: 'Square', round: 'Round' }

function Stepper({ label, text, onStep }: { label: string; text: string; onStep: (direction: 1 | -1) => void }) {
  return (
    <div className="column-stepper">
      <button type="button" className="option-button" aria-label={`Smaller ${label.toLowerCase()}`} onClick={() => onStep(-1)}>
        −
      </button>
      <output aria-label={label}>{text}</output>
      <button type="button" className="option-button" aria-label={`Larger ${label.toLowerCase()}`} onClick={() => onStep(1)}>
        +
      </button>
    </div>
  )
}

/** The fields both cards share. Only where a change goes differs between the two cards. */
function ColumnFields({ value, onChange }: { value: ColumnSettings; onChange: (patch: Partial<ColumnSettings>) => void }) {
  return (
    <>
      <OptionGroup label="Section">
        {COLUMN_SECTIONS.map((section) => (
          <OptionButton key={section} selected={value.section === section} onClick={() => onChange({ section })}>
            {SECTION_LABELS[section]}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Width">
        <Stepper
          label="Width"
          text={`${value.width.toFixed(2)} m`}
          onStep={(direction) => onChange({ width: stepColumnWidth(value.width, direction) })}
        />
      </OptionGroup>
      <OptionGroup label="Height">
        <Stepper
          label="Height"
          text={`${value.height.toFixed(1)} m`}
          onStep={(direction) => onChange({ height: stepColumnHeight(value.height, direction) })}
        />
      </OptionGroup>
    </>
  )
}

/** The tool's card: the settings of the next column placed. */
export function ColumnOptions() {
  const settings = useUI((s) => s.columnSettings)
  return (
    <>
      <ColumnFields value={settings} onChange={(patch) => useUI.getState().setColumnSettings(patch)} />
      <p className="column-hint">Snaps to wall ends, else the 0.5 m grid.</p>
    </>
  )
}

/** One commit per change; none when the value does not change (a stepper at its limit, a chosen section again). */
function editColumn(id: Id, patch: Partial<ColumnSettings>): void {
  const house = useHouse.getState()
  const current = house.doc.columns[id]
  if (!current) return
  const next = { section: patch.section ?? current.section, width: patch.width ?? current.width, height: patch.height ?? current.height }
  if (next.section === current.section && next.width === current.width && next.height === current.height) return
  house.commit('Edit column', (draft) => {
    const target = draft.columns[id]
    target.section = next.section
    target.width = next.width
    target.height = next.height
  })
}

/** The card of a selected column. */
export function SelectedColumnOptions() {
  const id = useUI((s) => (s.selection?.kind === 'column' ? s.selection.id : undefined))
  const column = useHouse((s) => (id ? s.doc.columns[id] : undefined))
  if (!column) return null
  return <ColumnFields value={column} onChange={(patch) => editColumn(column.id, patch)} />
}
