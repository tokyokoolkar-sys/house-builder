// v57 (SPEC v57 rules 9, 19 and 25): what the bar and More change on one column or on several.
import { editEach, given, type Given, type Ids } from '../../core/editEach'
import type { ColumnSection } from '../../core/types'

/** A picture: the section, and nothing else. */
export const setColumnSection = (ids: Ids, section: ColumnSection): void => void editEach('Edit column', 'column', ids, (own) => ({ ...own, section }))

export const setColumnWidth = (ids: Ids, width: Given<number>): void => void editEach('Edit column', 'column', ids, (own) => ({ ...own, width: given(width, own.width) }))
