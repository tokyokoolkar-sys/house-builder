// v57 (SPEC v57 rules 8, 9 and 19): a column in the bar, the strip and More.
import { columnPart } from '../../../core/finishEdit'
import type { ColumnSection } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { ColumnAhead } from '../../columns/ColumnAhead'
import { setColumnSection } from '../../columns/columnEdit'
import { pickColumn } from '../../columns/columnSettings'
import { ColumnMore } from '../ColumnMore'
import { COLUMN_PICTURES } from '../partPictures'
import type { KindFile } from './record'

export const column: KindFile = {
  thing: {
    kind: 'column',
    nouns: () => ({ one: 'column', many: 'columns' }),
    pictures: {
      all: () => COLUMN_PICTURES,
      of: (doc, id) => (Object.hasOwn(doc.columns, id) ? doc.columns[id].section : null),
      pick: (ids, look) => setColumnSection(ids, look as ColumnSection),
    },
    colours: (doc, id) => (Object.hasOwn(doc.columns, id) ? [{ menu: 'column', label: 'Column', part: columnPart(id) }] : []),
    More: ColumnMore,
  },
  parts: [
    {
      id: 'column',
      places: ['column'],
      First: ColumnAhead,
      strip: {
        noun: 'column',
        how: 'Click where it goes. It catches the ends and the faces of walls.',
        pictures: COLUMN_PICTURES,
        useLook: () => useUI((s) => s.columnSettings.section),
        pick: (look) => pickColumn(look as ColumnSection),
      },
    },
  ],
}
