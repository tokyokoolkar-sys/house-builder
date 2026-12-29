// v57 (SPEC v57 rule 9): the column in the hand: the picture taken last, and the width and the finish as they were used last, kept in this
// browser. How tall it is goes by the storey (core/levels) until a column of that storey is given another height.
import { asInHouse, keep, keptText, keptValue, onHandChange } from '../../core/kept'
import type { Column, ColumnSection } from '../../core/types'
import { useUI, type ColumnSettings } from '../../core/ui'
import { sameFinish } from '../catalog/catalogRules'
import { clampColumnWidth } from './columnRules'

export const COLUMN_KEY = 'house-builder:column'

const KEPT = ['section', 'width', 'finish'] as const satisfies readonly (keyof ColumnSettings)[]
type Kept = Pick<ColumnSettings, (typeof KEPT)[number]>

const { columnSettings: FIRST } = useUI.getInitialState()
const keptOf = ({ section, width, finish }: Kept): Kept => ({ section, width, finish })

/** What was kept, field by field: one that says nothing sensible is left out. */
export function readColumnSettings(text: string | null): Partial<Kept> {
  const kept = keptValue(text)
  const read = (field: keyof Kept) => {
    if (kept?.[field] === undefined) return []
    const own = { id: 'c', at: { x: 0, z: 0 }, ...FIRST, [field]: kept[field] }
    const value = asInHouse((doc) => void (doc.columns.c = { ...own, levelId: doc.levels[0].id } as Column), (doc) => doc.columns.c?.[field])
    return value === undefined || (field === 'width' && clampColumnWidth(value as number) !== value) ? [] : [[field, value]]
  }
  return Object.fromEntries(KEPT.flatMap(read))
}

useUI.getState().setColumnSettings(readColumnSettings(keptText(COLUMN_KEY)))

useUI.subscribe(({ columnSettings: now }, { columnSettings: was }) => {
  if (KEPT.some((field) => now[field] !== was[field])) keep(COLUMN_KEY, keptOf(now))
})

// Its section is the picture's to say. What follows another part or was only lifted has its height from there.
onHandChange((doc, last) => {
  const heard: Partial<ColumnSettings> = {}
  for (const column of Object.values(doc.columns)) {
    const was = last.columns[column.id]
    if (!was || was === column) continue
    if (column.width !== was.width) heard.width = column.width
    if (!sameFinish(column.finish, was.finish)) heard.finish = structuredClone(column.finish)
    if (column.height !== was.height && column.base === was.base && !column.follower && column.levelId === useUI.getState().activeLevelId) heard.height = column.height
  }
  if (Object.keys(heard).length > 0) useUI.getState().setColumnSettings(heard)
})

/** A picture under "New column": the next one is that. */
export const pickColumn = (section: ColumnSection): void => useUI.getState().setColumnSettings({ section })
