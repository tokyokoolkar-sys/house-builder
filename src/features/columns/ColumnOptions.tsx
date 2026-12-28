// The column cards: the tool's card sets what the tool places; a selected column's card edits that column.
import { COLUMN_HEIGHT_MAX, COLUMN_HEIGHT_MIN, COLUMN_SECTIONS, COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN } from '../../core/constants'
import { columnPart } from '../../core/finishEdit'
import { bottomOf } from '../../core/levels'
import { setBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { ColumnSection, Id } from '../../core/types'
import { useUI, type ColumnSettings } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { METRE_STEPS } from '../../scene/arrowMath'
import { shownHeight } from '../walls/wallHeight'
import { columnHeightMax, stepColumnHeight, stepColumnWidth } from './columnRules'
import { StandsAt } from '../walls/StandsAt'
import { FollowsGroup } from '../follow/FollowRows'
import { useCardId, useFollowerOf } from '../follow/useFollower'
import './columns.css'

const SECTION_LABELS: Record<ColumnSection, string> = { square: 'Square', round: 'Round' }

/** The fields both cards share. Only where a change goes differs between the two cards. */
function ColumnFields({
  value,
  onChange,
  heightMax = COLUMN_HEIGHT_MAX,
  linked = false,
}: {
  value: ColumnSettings
  onChange: (patch: Partial<ColumnSettings>) => void
  /** v13: a column on a platform stops at its level's wall top */
  heightMax?: number
  /** v48 (SPEC v48 rule 5): a follower's column, whose height is its source's */
  linked?: boolean
}) {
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
        <NumberField
          label="Width"
          value={value.width}
          rule={{ min: COLUMN_WIDTH_MIN, max: COLUMN_WIDTH_MAX, step: METRE_STEPS.step }}
          format={(width) => `${width.toFixed(2)} m`}
          onCommit={(width) => onChange({ width })}
          onStep={(direction) => onChange({ width: stepColumnWidth(value.width, direction) })}
        />
      </OptionGroup>
      {linked ? null : (
        <OptionGroup label="Height">
          <NumberField
            label="Height"
            value={value.height}
            rule={{ min: COLUMN_HEIGHT_MIN, max: heightMax, step: METRE_STEPS.step }}
            format={shownHeight}
            onCommit={(height) => onChange({ height })}
            onStep={(direction) => onChange({ height: stepColumnHeight(value.height, direction, heightMax) })}
          />
        </OptionGroup>
      )}
    </>
  )
}

/** The tool's card: the settings of the next column placed. */
export function ColumnOptions() {
  const settings = useUI((s) => s.columnSettings)
  return (
    <>
      <ColumnFields value={settings} onChange={(patch) => useUI.getState().setColumnSettings(patch)} />
      <p className="column-hint">Snaps to wall ends, else the points grid; hold Alt and nothing snaps.</p>
    </>
  )
}

/** One commit per change; none when the value does not change (a stepper at its limit, a chosen section again). */
function editColumn(id: Id, patch: Partial<ColumnSettings>): void {
  const house = useHouse.getState()
  const current = house.doc.columns[id]
  if (!current) return
  const height = Math.min(patch.height ?? current.height, columnHeightMax(house.doc, current))
  const next = { section: patch.section ?? current.section, width: patch.width ?? current.width, height }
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
  const id = useCardId('column')
  const column = useHouse((s) => (id ? s.doc.columns[id] : undefined))
  const heightMax = useHouse((s) => (column ? columnHeightMax(s.doc, column) : COLUMN_HEIGHT_MAX))
  const linked = useFollowerOf('column', id) !== undefined
  if (!column) return null
  return (
    <>
      <FollowsGroup kind="column" id={column.id} />
      <ColumnFields value={column} heightMax={heightMax} linked={linked} onChange={(patch) => editColumn(column.id, patch)} />
      {linked ? null : <StandsAt value={bottomOf(column)} onCommit={(base) => setBase('column', column.id, base)} />}
      <FinishPicker key={column.id} parts={[{ key: 'column', label: 'Column', part: columnPart(column.id) }]} />
    </>
  )
}
