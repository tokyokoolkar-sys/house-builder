// Test docs for the cell editor: a wall whose side carries a pattern facade.
import { defaultPattern } from '../../../core/facadePattern'
import type { Facade, FacadeCell, HouseDoc } from '../../../core/types'
import { docWith } from '../../walls/testDocs'
import type { CellEditorTarget } from '../editorStore'

export function patternLayer(cell?: FacadeCell): Facade {
  const pattern = defaultPattern()
  if (cell) pattern.cell = cell
  return { kind: 'pattern', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.2, finish: { kind: 'painted', color: '#f6f1e7' }, pattern }
}

/** A wall "a" whose left side carries a pattern facade (the plain brick). */
export function patternDoc(cell?: FacadeCell): HouseDoc {
  const doc = docWith({ a: [0, 0, 4, 0] })
  doc.walls.a.facade = { left: patternLayer(cell) }
  return doc
}

export const WALL: CellEditorTarget = { kind: 'wall', wallId: 'a', side: 'left' }
