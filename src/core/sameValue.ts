const isPlain = (value: object): boolean => Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype

/**
 * Whether two plain values say the same, however deep: what comparing their JSON tells, without writing them out. A commit makes every
 * object of the house anew, and each wall and window drawn is held to what it was.
 */
export function sameValue(one: unknown, other: unknown): boolean {
  if (Object.is(one, other) || one === other) return true
  if (typeof one !== 'object' || typeof other !== 'object' || one === null || other === null) return false
  // A Map, a line and the like say nothing by their keys: another one is another.
  if (![one, other].every(isPlain) || Array.isArray(one) !== Array.isArray(other)) return false
  const keys = Object.keys(one)
  if (keys.length !== Object.keys(other).length) return false
  return keys.every((key) => Object.hasOwn(other, key) && sameValue((one as Record<string, unknown>)[key], (other as Record<string, unknown>)[key]))
}
