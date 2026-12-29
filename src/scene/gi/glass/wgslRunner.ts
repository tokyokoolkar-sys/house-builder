// Test helper: runs the functions of a generated WGSL text on numbers, so a test can ask a shader what it answers rather
// than how it is spelt. It knows what our own shaders use: numbers, vectors, let/var, if, for, calls. Whole numbers (1u) are
// bigints, so they divide as the card's do, but never wrap round. Atomics of workgroup memory are read and stored in turn. Everything else a shader reads (textures, uniforms,
// workgroup arrays) the test gives by name; a function given by name stands in for the shader's own. What it does not know
// it throws at (matrices, a name declared again inside a block); it does not check types, which is the browser's to do.

export type Value = number | bigint | boolean | Value[] | { [field: string]: Value }
type Scope = Map<string, Value>
type Run = (scope: Scope) => Value
/** what a statement ended with: nothing, continue, break, or a return and its value */
type End = undefined | 'continue' | 'break' | { value: Value }
type Do = (scope: Scope) => End
export type Given = Record<string, Value | ((...of: never[]) => unknown)>

const each = (of: (...x: number[]) => number) => {
  const run = (...args: Value[]): Value => {
    const wide = args.find(Array.isArray)
    return wide ? wide.map((_, i) => run(...args.map((a) => (Array.isArray(a) ? a[i] : a)))) : of(...(args as number[]))
  }
  return run
}
const vec = (n: number, as: (x: Value) => Value) => (...of: Value[]) => {
  const flat = of.flat().map(as)
  return flat.length === 1 ? Array<Value>(n).fill(flat[0]) : flat.length ? flat : Array<Value>(n).fill(as(0))
}
const float = (x: Value) => Number(x)
const whole = (x: Value) => (typeof x === 'bigint' ? x : BigInt(Math.trunc(Number(x))))
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
const dot = (a: Value, b: Value) => (a as number[]).reduce((sum, x, i) => sum + x * (b as number[])[i], 0)
const BUILT_IN: Record<string, (...of: never[]) => unknown> = {
  f32: float,
  u32: whole,
  i32: whole,
  ...Object.fromEntries([2, 3, 4].flatMap((n) => [[`vec${n}f`, vec(n, float)], [`vec${n}u`, vec(n, whole)], [`vec${n}`, vec(n, (x) => x)]])),
  ...Object.fromEntries((['abs', 'floor', 'sqrt', 'sin', 'cos', 'sign'] as const).map((name) => [name, each(Math[name])])),
  fract: each((x) => x - Math.floor(x)),
  min: each(Math.min),
  max: each(Math.max),
  pow: each(Math.pow),
  clamp: each(clamp),
  mix: each((a, b, t) => a + (b - a) * t),
  smoothstep: each((low, high, x) => {
    const t = clamp((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)
  }),
  dot,
  length: (a: Value) => Math.sqrt(dot(a, a)),
  normalize: (a: Value) => (a as number[]).map((x) => x / Math.sqrt(dot(a, a))),
  select: (no: Value, yes: Value, which: Value) => (Array.isArray(which) ? which.map((w, i) => (w ? (yes as Value[])[i] : (no as Value[])[i])) : which ? yes : no),
  all: (a: Value) => (a as Value[]).every(Boolean),
  any: (a: Value) => (a as Value[]).some(Boolean),
  atomicLoad: ([of, at]: [Value[], Value]) => of[Number(at)],
  atomicStore: ([of, at]: [Value[], Value], x: Value) => (of[Number(at)] = x),
}

type Two = (a: never, b: never) => Value
const LEVELS: Record<string, Two>[] = [
  { '||': (a: boolean, b: boolean) => a || b },
  { '&&': (a: boolean, b: boolean) => a && b },
  { '&': (a: bigint, b: bigint) => a & b },
  { '==': (a: Value, b: Value) => a === b, '!=': (a: Value, b: Value) => a !== b },
  { '<': (a: number, b: number) => a < b, '>': (a: number, b: number) => a > b, '<=': (a: number, b: number) => a <= b, '>=': (a: number, b: number) => a >= b },
  { '>>': (a: bigint, b: bigint) => a >> b },
  { '+': (a: number, b: number) => a + b, '-': (a: number, b: number) => a - b },
  { '*': (a: number, b: number) => a * b, '/': (a: number, b: number) => a / b, '%': (a: number, b: number) => a % b },
]
const both = (of: Two, a: Value, b: Value): Value => {
  const wide = Array.isArray(a) ? a : b
  if (Array.isArray(wide) && Array.isArray(wide[0])) throw new Error('WGSL: no matrices here')
  if (Array.isArray(wide)) return wide.map((_, i) => both(of, Array.isArray(a) ? a[i] : a, Array.isArray(b) ? b[i] : b))
  // A bare 1 is either kind of number.
  if (typeof a === 'bigint' && typeof b === 'number') return of(a as never, BigInt(b) as never)
  if (typeof a === 'number' && typeof b === 'bigint') return of(BigInt(a) as never, b as never)
  return of(a as never, b as never)
}
const channel = (name: string) => 'xyzwrgba'.indexOf(name) % 4
const part = (of: Value, name: string): Value => {
  if (!Array.isArray(of)) return (of as { [field: string]: Value })[name]
  const at = [...name].map((c) => of[channel(c)])
  return at.length === 1 ? at[0] : at
}

/** The functions of this WGSL, each called by its name with what it takes; `given` holds what the shader reads. */
export function runWgsl(wgsl: string, given: Given = {}) {
  const words: string[] = wgsl.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').match(/\d[\w.]*(?:(?<=[eE])[+-]\d+)?[fu]?|[A-Za-z_]\w*|[-+*/%]=|[=!<>]=|>>|&&|\|\||->|\S/g) ?? []
  for (const [name, own] of Object.entries(given)) if (typeof own === 'function' && !words.includes(name)) throw new Error(`WGSL: ${name} is given but never called`)
  let at = 0
  /** the names each open block has declared so far */
  const open: string[][] = []
  const eat = (word: string) => (words[at] === word ? (at++, true) : false)
  const need = (word: string) => {
    if (!eat(word)) throw new Error(`WGSL: ${word} expected, not ${words.slice(at - 4, at + 4).join(' ')}`)
  }
  /** a type's <...>, which says nothing here */
  const template = () => {
    if (!/^(vec\d|mat\dx\d|array|ptr|atomic|texture_\w+)$/.test(words[at - 1]) || !eat('<')) return
    for (let depth = 1; depth; at++) depth += { '<': 1, '>': -1, '>>': -2 }[words[at]] ?? 0
  }
  const type = () => {
    at++
    template()
  }
  const list = (): Run[] => {
    const of: Run[] = []
    while (!eat(')')) {
      of.push(expression())
      eat(',')
    }
    return of
  }
  const atom = (): Run => {
    const word = words[at++]
    if (word === '-') return ((of) => (scope: Scope) => both(((a: number, b: number) => a * b) as Two, of(scope), -1))(atom())
    if (word === '!') return ((of) => (scope: Scope) => !of(scope))(atom())
    // &name[ i ], as the atomics take it: the array and the place in it.
    if (word === '&') {
      const name = words[at++]
      need('[')
      const index = expression()
      need(']')
      return (scope) => [given[name] as Value, index(scope)]
    }
    let of: Run
    if (word === '(') {
      of = expression()
      need(')')
    } else if (/^\d/.test(word)) {
      const value = word.endsWith('u') ? BigInt(word.slice(0, -1)) : Number(word.replace(/f$/, ''))
      of = () => value
    } else if (word === 'true' || word === 'false') of = () => word === 'true'
    else {
      template()
      if (eat('(')) {
        const args = list()
        of = (scope) => call(word, args.map((arg) => arg(scope)))
      } else
        of = (scope) => {
          const value = scope.has(word) ? scope.get(word) : (given[word] as Value | undefined)
          if (value === undefined) throw new Error(`WGSL: ${word} is not given`)
          return value
        }
    }
    for (;;) {
      const from = of
      if (eat('.')) {
        const name = words[at++]
        of = (scope) => part(from(scope), name)
      } else if (eat('[')) {
        const index = expression()
        need(']')
        of = (scope) => (from(scope) as Value[])[Number(index(scope))]
      } else return of
    }
  }
  const expression = (level = 0): Run => {
    if (level === LEVELS.length) return atom()
    let left = expression(level + 1)
    for (let op = LEVELS[level][words[at]]; op; op = LEVELS[level][words[at]]) {
      const [a, does] = [left, op]
      if (/^[/%]$/.test(words[at]) && /^\d+$/.test(words[at - 1]) && /^\d+$/.test(words[at + 1])) throw new Error('WGSL: two bare whole numbers divided')
      at++
      const b = expression(level + 1)
      left = (scope) => both(does, a(scope), b(scope))
    }
    return left
  }
  /** `name = ...`, `name += ...`, `name.x = ...`, `name[ i ] = ...`, or a call by itself */
  const assignment = (): Do => {
    if (words[at + 1] === '(') {
      const of = expression()
      return (scope) => (of(scope), undefined)
    }
    const name = words[at++]
    const path: (string | Run)[] = []
    while (words[at] === '.' || words[at] === '[')
      if (eat('.')) path.push(words[at++])
      else {
        at++
        path.push(expression())
        need(']')
      }
    const op = words[at++]
    const to = expression()
    const does = op === '=' ? undefined : LEVELS.find((of) => of[op[0]])?.[op[0]]
    return (scope) => {
      const keys = path.map((key) => (typeof key === 'string' ? key : Number(key(scope))))
      const home = scope.has(name) || !(name in given) ? undefined : (given as Record<string, Value>)
      const old = home ? home[name] : scope.get(name)!
      const put = (into: Value, [key, ...rest]: (string | number)[]): Value => {
        if (key === undefined) return does ? both(does, into, to(scope)) : to(scope)
        if (!Array.isArray(into)) return { ...(into as object), [key]: put((into as { [f: string]: Value })[key], rest) }
        const slot = typeof key === 'number' ? key : channel(key)
        // A given array (workgroup memory) is written in place, so that the test sees it; a vector in it is a new one.
        const next = home && typeof key === 'number' ? into : [...into]
        next[slot] = put(into[slot], rest)
        return next
      }
      const value = put(old, keys)
      if (home) home[name] = value
      else scope.set(name, value)
      return undefined
    }
  }
  const declaration = (): Do => {
    const name = words[at++]
    const kind = eat(':') ? words[at] : ''
    if (kind) type()
    const none: Value = /^(f32|bool)$/.test(kind) ? 0 : /^[iu]32$/.test(kind) ? 0n : [0, 0, 0, 0]
    // `let n = 7;` is a whole number.
    const bare = words[at] === '=' && words[at + 2] === ';' && /^\d+$/.test(words[at + 1]) && kind !== 'f32'
    const value: Run = eat('=') ? expression() : () => none
    const to: Run = bare ? (scope) => whole(value(scope)) : value
    open.at(-1)!.push(name)
    return (scope) => {
      if (scope.has(name)) throw new Error(`WGSL: ${name} is declared twice`)
      scope.set(name, to(scope))
      return undefined
    }
  }
  const simple = () => (eat('let') || eat('var') || eat('const') ? declaration() : assignment())
  /** what `read` reads, whose names are gone when it ends */
  const within = (read: () => Do): Do => {
    const own: string[] = []
    open.push(own)
    const does = read()
    open.pop()
    return (scope) => {
      const end = does(scope)
      for (const name of own) scope.delete(name)
      return end
    }
  }
  const block = (): Do =>
    within(() => {
      need('{')
      const lines: Do[] = []
      while (!eat('}')) lines.push(statement())
      return (scope) => {
        for (const line of lines) {
          const end = line(scope)
          if (end) return end
        }
        return undefined
      }
    })
  const statement = (): Do => {
    if (words[at] === '{') return block()
    if (eat(';')) return () => undefined
    if (eat('if')) {
      const [test, then] = [expression(), block()]
      const other: Do = eat('else') ? (words[at] === 'if' ? statement() : block()) : () => undefined
      return (scope) => (test(scope) ? then(scope) : other(scope))
    }
    if (eat('for'))
      return within(() => {
        need('(')
        const first = simple()
        need(';')
        const test = expression()
        need(';')
        const step = assignment()
        need(')')
        const body = block()
        return (scope) => {
          for (first(scope); test(scope); step(scope)) {
            const end = body(scope)
            if (end === 'break') break
            if (typeof end === 'object') return end
          }
          return undefined
        }
      })
    let of: Do
    if (eat('return')) {
      const value: Run = words[at] === ';' ? () => 0 : expression()
      of = (scope) => ({ value: value(scope) })
    } else if (eat('continue')) of = () => 'continue'
    else if (eat('break')) of = () => 'break'
    else of = simple()
    need(';')
    return of
  }
  /** each function's parameters and body, read when it is first called: a text holds many that no test asks for */
  const read = new Map<string, { names: string[]; body: Do }>()
  const fn = (name: string) => {
    const known = read.get(name)
    if (known) return known
    at = words.findIndex((word, i) => word === 'fn' && words[i + 1] === name)
    if (at < 0) return undefined
    at += 2
    need('(')
    const names: string[] = []
    while (!eat(')')) {
      while (eat('@')) {
        at++
        if (eat('(')) while (!eat(')')) at++
      }
      names.push(words[at++])
      need(':')
      type()
      eat(',')
    }
    while (words[at] !== '{') at++
    const made = { names, body: block() }
    read.set(name, made)
    return made
  }
  const call = (name: string, args: Value[]): Value => {
    const own = given[name]
    if (typeof own === 'function') return own(...(args as never[])) as Value
    const made = fn(name)
    if (made) {
      const end = made.body(new Map(made.names.map((of, i) => [of, args[i]])))
      return typeof end === 'object' ? end.value : 0
    }
    if (!BUILT_IN[name]) throw new Error(`WGSL: no function ${name}`)
    return BUILT_IN[name](...(args as never[])) as Value
  }
  return <T = Value>(name: string, ...args: Value[]) => call(name, args) as T
}
