/** "terracotta" → "Terracotta"; "clayTile" → "Clay tile". */
export function kindLabel(kind: string): string {
  const spaced = kind.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
