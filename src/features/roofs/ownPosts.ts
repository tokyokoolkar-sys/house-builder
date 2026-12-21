// v48 (SPEC v48 round 3 Q3): the posts that follow a roof, the parts of a Roof → Columns follower. They stand where a
// roof's outline puts them, so nothing that shapes a roof's outline reads them: not what holds an edge up (edgeSupports),
// not what a rounded corner keeps covered (roofCover). Not its own roof's, which they would push out as they stand by its
// edge, and not another roof's either: two roofs side by side, each with posts by the other's edge, would push each
// other out in turn on every commit and never settle.
import type { Column, HouseDoc } from '../../core/types'

/** True when the column is a post following a roof (a Roof → Columns follower made it). */
export function isRoofPost(doc: HouseDoc, column: Column): boolean {
  if (column.follower === undefined) return false
  return doc.followers?.[column.follower]?.pair === 'roof-columns'
}
