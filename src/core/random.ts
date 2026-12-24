// Seeded randomness shared by the generated street (features/site/street), its houses (features/street/neighbours) and the
// grown plants (features/plants).

/** mulberry32: a small, fast generator of numbers in [0, 1), the same sequence for the same seed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One 32-bit seed from several integers (a hash), so a part of the street gets its own stream. */
export function mixSeed(...parts: number[]): number {
  let h = 0x9e3779b9
  for (const part of parts) {
    h = Math.imul(h ^ (part >>> 0), 0x85ebca6b)
    h ^= h >>> 13
    h = Math.imul(h, 0xc2b2ae35)
    h ^= h >>> 16
  }
  return h >>> 0
}

/** A text's 32-bit seed (FNV-1a): the same text gives the same seed. */
export function textSeed(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return mixSeed(h)
}

export interface Random {
  /** a number in [a, b) */
  range: (a: number, b: number) => number
  pick: <T>(items: readonly T[]) => T
  chance: (p: number) => boolean
}

export function randomTools(random: () => number): Random {
  return {
    range: (a, b) => a + random() * (b - a),
    pick: (items) => items[Math.min(items.length - 1, Math.floor(random() * items.length))],
    chance: (p) => random() < p,
  }
}
