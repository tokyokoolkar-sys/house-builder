import { sealInTests } from './untouched'

/**
 * `make`, kept by what it was given as text: the same numbers and names give the same answer without the work, in whatever house they
 * stand. Only for what is worked out from nothing but these. For the outlines of a storey, most of which stay as they are when a
 * wall moves. The last `keep` answers are held, whatever house they were for; the longest unasked for goes first. They are shared:
 * read only, and sealed under the tests.
 */
export function byText<Given extends unknown[], Answer>(make: (...given: Given) => Answer, keep = 512): (...given: Given) => Answer {
  const kept = new Map<string, { answer: Answer }>()
  return (...given) => {
    const key = JSON.stringify(given)
    let one = kept.get(key)
    if (!one) {
      one = { answer: make(...given) }
      sealInTests(one.answer)
    }
    kept.delete(key)
    kept.set(key, one)
    if (kept.size > keep) kept.delete(kept.keys().next().value!)
    return one.answer
  }
}
