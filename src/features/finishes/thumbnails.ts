// The small textured tiles the finish cards show. Owned by the finishes renderer: each is the kind's
// pattern drawn in neutral greys on white, so a card can tint it with any colour (CSS multiply).
import type { FinishFamily } from '../../core/finishes'

/**
 * A data URL of a square tile of this kind's pattern, neutral grey on white; '' while a kind has no
 * pattern (plain kinds such as plaster or painted show the colour alone).
 */
export function finishThumbnail(family: FinishFamily, kind: string): string {
  void family
  void kind
  return ''
}
