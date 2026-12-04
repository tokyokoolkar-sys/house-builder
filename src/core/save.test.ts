import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from './doc'
import { importFile, initPersistence, parseDoc } from './save'
import { useHouse } from './store'
import { useUI } from './ui'

const valid = () => ({
  version: 1,
  walls: {
    w1: { id: 'w1', a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, bulge: 0, paint: { left: 'chalk', right: 'sage' } },
  },
  openings: { o1: { id: 'o1', wallId: 'w1', kind: 'door', offset: 1, flip: false } },
  floors: { f1: { id: 'f1', nodes: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }], material: 'oak' } },
  roofs: {
    r1: {
      id: 'r1',
      nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }],
      style: 'flat',
      pitchDeg: 35,
      ridgeAlongFirstEdge: true,
    },
  },
})
type Raw = ReturnType<typeof valid>
const parseWith = (change: (raw: Raw) => void) => {
  const raw = valid()
  change(raw)
  return parseDoc(JSON.stringify(raw))
}
// Lets a test put a wrong type into a field.
const set = (target: object, key: string, value: unknown) => void Reflect.set(target, key, value)
const drop = (target: object, key: string) => void Reflect.deleteProperty(target, key)

describe('parseDoc', () => {
  it('returns a valid document unchanged', () => {
    expect(parseDoc(JSON.stringify(valid()))).toEqual(valid())
  })

  it('accepts an empty document', () => {
    expect(parseDoc(JSON.stringify(emptyDoc()))).toEqual(emptyDoc())
  })

  it.each(['not json', '', '42', 'null', '[]', '"house"'])('rejects the non-object %j', (text) => {
    expect(parseDoc(text)).toBeInstanceOf(Error)
  })

  const rejections: [string, (raw: Raw) => void, RegExp][] = [
    ['a missing version', (r) => drop(r, 'version'), /version/],
    ['a wrong version', (r) => set(r, 'version', 2), /version/],
    ['missing walls', (r) => drop(r, 'walls'), /walls/],
    ['missing openings', (r) => drop(r, 'openings'), /openings/],
    ['missing floors', (r) => drop(r, 'floors'), /floors/],
    ['missing roofs', (r) => drop(r, 'roofs'), /roofs/],
    ['a collection that is an array', (r) => set(r, 'walls', []), /walls/],
    ['a record whose id differs from its key', (r) => set(r.walls.w1, 'id', 'other'), /walls\.w1\.id/],
    ['a wall end that is not a point', (r) => set(r.walls.w1, 'a', 3), /walls\.w1\.a/],
    ['a wall coordinate that is a string', (r) => set(r.walls.w1.b, 'x', '4'), /walls\.w1\.b\.x/],
    ['a wall without bulge', (r) => drop(r.walls.w1, 'bulge'), /bulge/],
    ['an unknown paint colour', (r) => set(r.walls.w1.paint, 'left', 'pink'), /paint\.left/],
    ['an unknown opening kind', (r) => set(r.openings.o1, 'kind', 'hatch'), /kind/],
    ['a non-numeric opening offset', (r) => set(r.openings.o1, 'offset', null), /offset/],
    ['a non-boolean flip', (r) => set(r.openings.o1, 'flip', 0), /flip/],
    ['an opening on a wall that does not exist', (r) => set(r.openings.o1, 'wallId', 'nope'), /wallId/],
    ['an opening on an inherited key', (r) => set(r.openings.o1, 'wallId', 'toString'), /wallId/],
    ['an unknown floor material', (r) => set(r.floors.f1, 'material', 'lava'), /material/],
    ['a floor with 2 nodes', (r) => void r.floors.f1.nodes.pop(), /floors\.f1\.nodes/],
    ['floor nodes that are not an array', (r) => set(r.floors.f1, 'nodes', {}), /floors\.f1\.nodes/],
    ['an unknown roof style', (r) => set(r.roofs.r1, 'style', 'dome'), /style/],
    ['a non-numeric pitch', (r) => set(r.roofs.r1, 'pitchDeg', '35'), /pitchDeg/],
    ['a non-boolean ridge flag', (r) => set(r.roofs.r1, 'ridgeAlongFirstEdge', 'yes'), /ridgeAlongFirstEdge/],
    ['a roof with 2 nodes', (r) => void r.roofs.r1.nodes.pop(), /roofs\.r1\.nodes/],
  ]

  it.each(rejections)('rejects %s with a message naming the field', (_name, change, message) => {
    const result = parseWith(change)
    expect(result).toBeInstanceOf(Error)
    expect((result as Error).message).toMatch(message)
  })

  it('rejects numbers that are not finite', () => {
    const text = JSON.stringify(valid()).replace('"offset":1', '"offset":1e999')
    expect(parseDoc(text)).toBeInstanceOf(Error)
  })
})

function memoryStorage(initial: string | null = null) {
  let value = initial
  return { getItem: () => value, setItem: vi.fn((_key: string, next: string) => void (value = next)) }
}
const messages = () => useUI.getState().toasts.map((t) => t.message)
const addFloor = (id: string) =>
  useHouse.getState().commit('Add floor', (draft) => {
    draft.floors[id] = { id, nodes: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }], material: 'oak' }
  })

describe('persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useHouse.getState().load(emptyDoc())
    useUI.setState({ toasts: [] })
  })
  afterEach(() => void vi.useRealTimers())

  it('loads the saved house on start', () => {
    const stop = initPersistence(memoryStorage(JSON.stringify(valid())))
    expect(useHouse.getState().doc).toEqual(valid())
    expect(useHouse.getState().canUndo).toBe(false)
    stop()
  })

  it('starts empty and says so when the saved house cannot be read', () => {
    const storage = memoryStorage('{oops')
    const stop = initPersistence(storage)
    expect(useHouse.getState().doc).toEqual(emptyDoc())
    expect(messages()).toEqual(['Saved house could not be read'])
    expect(storage.setItem).not.toHaveBeenCalled()
    stop()
  })

  it('saves once, 300 ms after the last change', () => {
    const storage = memoryStorage()
    const stop = initPersistence(storage)
    addFloor('a')
    vi.advanceTimersByTime(200)
    addFloor('b')
    vi.advanceTimersByTime(299)
    expect(storage.setItem).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    expect(storage.setItem).toHaveBeenCalledWith('house-builder:doc', JSON.stringify(useHouse.getState().doc))
    stop()
  })

  it('keeps the document and toasts the reason when an imported file is bad', async () => {
    const before = useHouse.getState().doc
    await importFile(new Blob(['{"version":7}']))
    expect(useHouse.getState().doc).toBe(before)
    expect(messages()[0]).toMatch(/version/)
  })

  it('loads a good imported file', async () => {
    await importFile(new Blob([JSON.stringify(valid())]))
    expect(useHouse.getState().doc).toEqual(valid())
  })
})
