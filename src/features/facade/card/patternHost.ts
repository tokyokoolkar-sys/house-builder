// v36 (SPEC v36 rules 11 and 14): what a pattern card is open on. A wall's side, or a freestanding screen railing
// (the cell editor's own target type, so the card, the face handles and the editor name a pattern alike). The layer and
// the face of each, read from a doc or a draft the same way. Pure.
import type { Facade, HouseDoc, Id, Side } from '../../../core/types'
import { screenFace, screenSegments, screenStretches } from '../../railings/screen/screenFace'
import type { CellEditorTarget } from '../editorStore'
import { facadeLimits } from '../../../core/openingShape'
import { patternFaceOf } from '../facadeGeometry'
import type { PatternFace } from '../pattern/drivers'
import type { FaceWindow } from '../pattern/windowLayout'
import { PRESET_GROUPS, type PresetGroup } from './presets'

/** A pattern's host: a wall's side, or a screen railing. */
export type PatternHost = CellEditorTarget

export const wallHost = (wallId: Id, side: Side): PatternHost => ({ kind: 'wall', wallId, side })
export const screenHost = (railingId: Id): PatternHost => ({ kind: 'railing', railingId })

/** The host as text: the same for the same host. */
export const hostKey = (host: PatternHost): string => (host.kind === 'wall' ? `wall:${host.wallId}:${host.side}` : `railing:${host.railingId}`)

export const sameHost = (a: PatternHost | null, b: PatternHost | null): boolean => (a && hostKey(a)) === (b && hostKey(b))

/**
 * The preset groups the host's picker offers: every group for a wall; for a screen the patterns only (SPEC v36 rule 14):
 * the old kinds hang their members off a wall.
 */
export const hostPresetGroups = (host: PatternHost): readonly PresetGroup[] => (host.kind === 'wall' ? PRESET_GROUPS : PRESET_GROUPS.filter((group) => group !== 'Simple'))

/** Whether the host's picker offers "None": a wall side may have no layer; a screen is its pattern. */
export const hostTakesNone = (host: PatternHost): boolean => host.kind === 'wall'

/** The host's layer, in a doc or a draft: a wall side's, or a screen's (a railing of another kind has none to edit). */
export function hostLayer(doc: HouseDoc, host: PatternHost): Facade | undefined {
  if (host.kind === 'wall') return Object.hasOwn(doc.walls, host.wallId) ? doc.walls[host.wallId].facade?.[host.side] : undefined
  const railing = Object.hasOwn(doc.railings, host.railingId) ? doc.railings[host.railingId] : undefined
  return railing?.kind === 'screen' ? railing.facade : undefined
}

/** The face the host's pattern covers (a wall's, or a screen's unfolded line); null when the host is gone. */
export function hostFace(doc: HouseDoc, host: PatternHost): PatternFace | null {
  if (host.kind === 'wall') {
    if (!Object.hasOwn(doc.walls, host.wallId)) return null
    // v38 (SPEC v38 rule 8): a curved face is measured along its line, the face moved out by the layer's gap.
    const layer = doc.walls[host.wallId].facade?.[host.side]
    return patternFaceOf(doc, doc.walls[host.wallId], host.side, layer ? facadeLimits(layer).gap : 0)
  }
  const railing = Object.hasOwn(doc.railings, host.railingId) ? doc.railings[host.railingId] : undefined
  return railing?.kind === 'screen' ? screenFace(railing) : null
}

/** The stretches the host's face is drawn in: a screen's stretches (v38 rule 5); null for a wall's face, drawn whole. */
export function hostWindows(doc: HouseDoc, host: PatternHost): FaceWindow[] | null {
  if (host.kind === 'wall') return null
  const railing = Object.hasOwn(doc.railings, host.railingId) ? doc.railings[host.railingId] : undefined
  return railing?.kind === 'screen' ? screenStretches(screenSegments(railing.nodes)).map((stretch) => ({ x0: stretch.s0, x1: stretch.s1 })) : null
}
