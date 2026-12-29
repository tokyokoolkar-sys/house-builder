// v57 (SPEC v57 rule 9): the pictures a thing cannot have where it stands, and why; each reason says of which, where they have different ones.
import type { Picture } from '../pictures'

export function refusals<Look extends string>(pictures: readonly Picture<Look>[], reasonFor: (look: Look) => string | null | undefined): { looks: readonly Look[]; says: string } | null {
  const reasons = new Map<string, Picture<Look>[]>()
  for (const picture of pictures) {
    const reason = reasonFor(picture.look)
    if (reason) reasons.set(reason, [...(reasons.get(reason) ?? []), picture])
  }
  if (reasons.size === 0) return null
  const says = [...reasons].map(([reason, those]) => (reasons.size === 1 ? reason : `${those.map(({ name }) => name).join(', ')}: ${reason}`))
  return { looks: [...reasons.values()].flat().map(({ look }) => look), says: says.join('. ') }
}
