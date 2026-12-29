// v57 (SPEC v57 rules 9, 19 and 25): what the bar and More change on one column or on several.
import { editEach, given, type Given, type Ids } from '../../core/editEach'
import { NO_COLUMN_ROOM } from '../../core/standing'
import type { ColumnSection } from '../../core/types'
import { columnHeightMax } from './columnRules'

/** A picture: the section, and nothing else. */
export const setColumnSection = (ids: Ids, section: ColumnSection): void => void editEach('Edit column', 'column', ids, (own) => ({ ...own, section }))

export const setColumnWidth = (ids: Ids, width: Given<number>): void => void editEach('Edit column', 'column', ids, (own) => ({ ...own, width: given(width, own.width) }))

/** A height for each; one whose ceiling is lower than that keeps its own. */
export const setColumnHeight = (ids: Ids, height: number): void =>
  void editEach('Edit column', 'column', ids, (own, doc) => (height > columnHeightMax(doc, own) + 1e-6 ? NO_COLUMN_ROOM : { ...own, height }))
