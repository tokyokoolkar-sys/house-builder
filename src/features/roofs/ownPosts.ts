// v48 (SPEC v48 round 3 Q3): a roof's own posts, the parts of a Roof → Columns follower of that roof. They stand where
// the roof's outline puts them, so nothing that shapes the outline reads them: not what holds an edge up (edgeSupports),
// not what a rounded corner keeps covered (roofCover). Otherwise a post would move the edge it stands by.
import type { Column, HouseDoc, Id } from '../../core/types'

/** True when the column is one of the roof's own posts (a Roof → Columns follower of it made it). */
export function isOwnPost(doc: HouseDoc, column: Column, roofId: Id | undefined): boolean {
  if (roofId === undefined || column.follower === undefined) return false
  const follower = doc.followers?.[column.follower]
  return follower?.pair === 'roof-columns' && follower.source === roofId
}
