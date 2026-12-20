// v46 (SPEC v46 rule 15): which bend handles the pointer is over, so the + that follows it along an edge stands aside.
const over = new Set<string>()

export const bendHovered = (): boolean => over.size > 0

export function hoverBend(key: string, on: boolean): void {
  if (on) over.add(key)
  else over.delete(key)
}
