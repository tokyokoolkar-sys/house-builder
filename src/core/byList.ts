/**
 * `make`, kept for the last few lists it was given: the same things in the same order give the same answer without the
 * work. For what is read on every change of the house while its walls stay as they are. The answers are shared: read only.
 * v55: `from` is only what it is worked out with: the list names everything of it that is read.
 */
export function byList<Item, Answer, From extends unknown[] = []>(make: (list: readonly Item[], ...from: From) => Answer, keep = 8): (list: readonly Item[], ...from: From) => Answer {
  const kept: { list: readonly Item[]; answer: Answer }[] = []
  return (list, ...from) => {
    const at = kept.findIndex((one) => one.list.length === list.length && one.list.every((item, i) => item === list[i]))
    const one = at < 0 ? { list: [...list], answer: make(list, ...from) } : kept.splice(at, 1)[0]
    kept.unshift(one)
    kept.length = Math.min(kept.length, keep)
    return one.answer
  }
}
