// v57: the maker of shaders for where Bounced light is off: each sort once, one compile at a time, and nothing kept once it is let go of.
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, type Material, type Object3D } from 'three'
import { expect, it } from 'vitest'
import type { CompilingRenderer } from './compileThrough'
import { PlainShapes } from './plainShapes'

/** Three's renderer as a compile sees it; each compile takes a few tasks. */
function stub() {
  const compiled: string[][] = []
  let at = 0
  let most = 0
  let fails = false
  const renderer: CompilingRenderer = {
    async compileAsync(root: Object3D) {
      most = Math.max(most, ++at)
      await new Promise((resolve) => setTimeout(resolve, 5))
      at--
      if (fails) throw new Error('no')
      compiled.push(root.children.map((child) => child.userData.shapeKey as string))
    },
    getRenderTarget: () => null,
    setRenderTarget() {},
    _finishPreCompile() {},
  }
  return { renderer, compiled, most: () => most, fail: (now: boolean) => (fails = now) }
}
const material = new MeshBasicMaterial()
const root = (...keys: string[]) => {
  const group = new Group()
  for (const key of keys) {
    const mesh = new Mesh(new BoxGeometry(), material)
    mesh.userData.shapeKey = key
    group.add(mesh)
  }
  return group
}
const make = (renderer: CompilingRenderer) => new PlainShapes(renderer, new Scene(), () => new PerspectiveCamera())

it('makes each sort once, and never two at a time', async () => {
  const { renderer, compiled, most } = stub()
  const shapes = make(renderer)
  await Promise.all([shapes.compileShapes(root('a', 'b')), shapes.compileShapes(root('b', 'c')), make(renderer).compileShapes(root('d'))])
  expect(compiled.flat().sort()).toEqual(['a', 'b', 'c', 'd'])
  expect(most()).toBe(1)
})

it('a second ask for a sort that is still being made hears how that ends, and the sort is made anew if it fails', async () => {
  const { renderer, compiled, fail } = stub()
  const shapes = make(renderer)
  fail(true)
  const asks = [shapes.compileShapes(root('a')), shapes.compileShapes(root('a'))]
  expect((await Promise.allSettled(asks)).map(({ status }) => status)).toEqual(['rejected', 'rejected'])
  fail(false)
  const ends: string[] = []
  await Promise.all([shapes.compileShapes(root('a')).then(() => ends.push('first')), shapes.compileShapes(root('a')).then((made) => ends.push(`second ${made}, with ${compiled.length} made`))])
  expect(ends).toEqual(['first', 'second true, with 1 made'])
  expect(compiled).toEqual([['a']])
})

it('makes one again that failed', async () => {
  const { renderer, compiled, fail } = stub()
  const shapes = make(renderer)
  fail(true)
  await expect(shapes.compileShapes(root('a'))).rejects.toThrow('no')
  fail(false)
  await shapes.compileShapes(root('a'))
  expect(compiled).toEqual([['a']])
})

it('keeps its own of each material until it is let go of, and then lets go of them once the compile has ended', async () => {
  const { renderer } = stub()
  const shapes = make(renderer)
  const group = root('a')
  const mesh = group.children[0] as Mesh
  const making = shapes.compileShapes(group)
  await new Promise((resolve) => setTimeout(resolve, 2))
  expect(mesh.material).not.toBe(material)
  // three goes on making things for it until the compile ends, and hears of no end that came before.
  let heard = 0
  ;(mesh.material as Material).addEventListener('dispose', () => void heard++)
  shapes.dispose()
  expect(heard).toBe(0)
  await making
  expect(heard).toBe(1)
})

it('starts none that waited for its turn once its maker is gone', async () => {
  const { renderer, compiled } = stub()
  const [first, second] = [make(renderer), make(renderer)]
  const makings = [first.compileShapes(root('a')), second.compileShapes(root('b'))]
  await new Promise((resolve) => setTimeout(resolve, 2))
  second.dispose()
  await Promise.all(makings)
  expect(compiled).toEqual([['a']])
})
