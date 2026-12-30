// v57: what is drawn of a street that is still hidden is set up some at a time, and not to be seen meanwhile.
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, LineSegments, Mesh } from 'three'
import { expect, it } from 'vitest'
import { setUp } from './settingUp'

const things = (n: number) => Array.from({ length: n }, () => new Mesh(new BoxGeometry()))
/** what three sets up in the next picture, and what of it can be seen */
const met = (root: Group) => {
  const found: (Mesh | LineSegments)[] = []
  root.traverseVisible((object) => void ('geometry' in object && found.push(object as Mesh)))
  return { found, seen: found.filter((object) => (object as Mesh).count !== 0) }
}

it('sets up a few in each picture, every one once all are asked for, and none can be seen before it is done', () => {
  const root = new Group().add(...things(100), new Group().add(new LineSegments(new BufferGeometry())))
  root.visible = false
  const setting = setUp(root)
  expect(met(root).found).toEqual([])
  const sizes: number[] = []
  while (!setting.step()) {
    sizes.push(met(root).found.length)
    expect(met(root).seen).toEqual([])
  }
  // each picture adds to what the ones before it have, never more than it has room for
  expect(sizes.at(-1)).toBe(101)
  expect(Math.max(...sizes.map((size, i) => size - (sizes[i - 1] ?? 0)))).toBeLessThanOrEqual(40)
  setting.done()
  expect(met(root).seen).toHaveLength(101)
})

it('hides what comes while it goes on, and waits for it too', () => {
  const root = new Group().add(...things(3))
  const setting = setUp(root)
  expect(setting.step()).toBe(false)
  const [late] = things(1)
  root.add(late)
  expect(setting.step()).toBe(false)
  expect([late.visible, late.count]).toEqual([true, 0])
  expect(setting.step()).toBe(true)
})

it('shows everything when it is ended before all are set up', () => {
  const root = new Group().add(...things(90))
  const setting = setUp(root)
  setting.step()
  setting.done()
  expect(met(root).seen).toHaveLength(90)
})

it('sends no more of their shapes to the card in one picture than it has room for, a shape of many meshes once', () => {
  /** a mesh with a shape of so many megabytes */
  const heavy = (megabytes: number) => {
    const shape = new BufferGeometry()
    shape.setAttribute('position', new BufferAttribute(new Float32Array(megabytes * 250_000), 1))
    return new Mesh(shape)
  }
  const big = heavy(5)
  const [first, second, third] = [heavy(1.2), heavy(1.2), heavy(1.2)]
  const again = new Mesh(big.geometry)
  const setting = setUp(new Group().add(big, first, second, again, third))
  const pictures: Mesh[][] = []
  const all = [big, first, second, again, third]
  while (!setting.step()) pictures.push(all.filter(({ visible }) => visible))
  expect(pictures).toEqual([[big], [big, first, second, again], all])
})
