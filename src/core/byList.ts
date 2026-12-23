/**
 * `make`, kept for the last few lists it was given: the same things in the same order give the same answer without the
 * work. For what is read on every change of the house while its walls stay as they are. The answers are shared: read only.
 */
export function byList<Item extends object, Answer>(make: (list: readonly Item[]) => Answer, keep = 8): (list: readonly Item[]) => Answer {
  const kept: { list: readonly Item[]; answer: Answer }[] = []
  return (list) => {
    const at = kept.findIndex((one) => one.list.length === list.length && one.list.every((item, i) => item === list[i]))
    const one = at < 0 ? { list: [...list], answer: make(list) } : kept.splice(at, 1)[0]
    kept.unshift(one)
    kept.length = Math.min(kept.length, keep)
    return one.answer
  }
}
