// v56: how much later the light of a short stop comes because a rebuild lets the pictures of a pull go by (HOLD_MS). At most 0.25 s was
// agreed (DECISIONS, "Late pictures after a change"). Played out on a clock of its own: the pictures, the timers and what each piece costs.
import { BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial, Scene } from 'three'
import { ClusteredBVH } from 'three-mesh-bvh/src/webgpu/ClusteredBVH.js'
import { afterEach, expect, it, vi } from 'vitest'
import { castersChangedAt, keepShadow } from '../sky/shadowKeeper'
import { ClusterTree } from './clusterTree'
import { DDGISystem, GIBVH } from './ddgiSystem'

/** What a piece costs on the 40-room house (ms): a shape's own tree, the clusters, the tree over them all; and a look at the clock. */
const COST = { shape: 2, clusters: 4, tree: 13, look: 0.25 }
const MESHES = 50
/** A pull of one second, a stop, and two seconds more, a step every 16 ms. */
const [PRESSED, STOPPED, ON_AGAIN, LET_GO, END] = [4000, 5000, 5250, 7250, 9000]

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const turnOfTasks = (() => {
  const real = setImmediate
  return () => new Promise<void>((resolve) => real(resolve))
})()

/** When the first light came that shows the house as it stood in the stop; `waits`: as the app does, else told of no change, so that nothing waits. */
async function lightOfTheStop(picture: number, drawing: number, waits: boolean): Promise<number> {
  let now = 1000
  let timers: { at: number; id: number; run: () => void }[] = []
  let asked: ((began: number) => void)[] = []
  let ids = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += COST.look))
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('setTimeout', (run: () => void, ms = 0) => (timers.push({ at: now + Math.max(ms, 1), id: ++ids, run }), ids))
  vi.stubGlobal('clearTimeout', (id: number) => void (timers = timers.filter((timer) => timer.id !== id)))
  vi.stubGlobal('requestAnimationFrame', (run: (began: number) => void) => (asked.push(run), ++ids))

  const scene = new Scene()
  const sun = new DirectionalLight()
  sun.castShadow = true
  const meshes = Array.from({ length: MESHES }, (_, i) => {
    const mesh = new Mesh(new BoxGeometry(1, 1 + (i % 3), 1), new MeshStandardMaterial())
    mesh.position.set((i % 10) * 1.5, 0, Math.floor(i / 10) * 1.5)
    return Object.assign(mesh, { castShadow: true, receiveShadow: true })
  })
  scene.add(sun, sun.target, ...meshes)
  scene.updateMatrixWorld()
  const hand = { moving: false }
  const told = waits ? { handMoving: () => hand.moving, changedAt: castersChangedAt } : {}
  const system = new DDGISystem({ library: { materialNodes: new Map() }, compute() {} } as never, scene, { content: () => scene, inputHeld: () => hand.moving, ...told } as never)

  // The steps made when the tree of the light now shown was begun.
  let steps = 0
  let begunWith = 0
  const clustered = ClusteredBVH.prototype as unknown as { init(options: unknown): void }
  const { init } = clustered
  vi.spyOn(clustered, 'init').mockImplementation(function (this: unknown, options) {
    init.call(this, options)
    if (!(this instanceof ClusterTree)) return
    now += COST.clusters
    begunWith = steps
  })
  const tree = ClusterTree.prototype as unknown as { splitNode(node: unknown): void }
  const { splitNode } = tree
  vi.spyOn(tree, 'splitNode').mockImplementation(function (this: unknown, node) {
    splitNode.call(this, node)
    now += COST.tree / (2 * MESHES)
  })
  const own = GIBVH.prototype as unknown as { build(...given: unknown[]): unknown }
  const { build } = own
  vi.spyOn(own, 'build').mockImplementation(function (this: unknown, ...given) {
    now += COST.shape
    return build.apply(this, given)
  })

  const release = keepShadow(sun, scene)
  system.setEnabled(true)
  const hands = [
    ...Array.from({ length: Math.floor((STOPPED - PRESSED) / 16) + 1 }, (_, i) => PRESSED + i * 16),
    ...Array.from({ length: Math.floor((LET_GO - ON_AGAIN) / 16) + 1 }, (_, i) => ON_AGAIN + i * 16),
  ]
  const inTheStop = hands.filter((at) => at <= STOPPED).length
  let next = now
  let builds = 0
  let came = Infinity
  while (now < END && came === Infinity) {
    const timer = timers.reduce<(typeof timers)[number] | undefined>((first, one) => (first && (first.at < one.at || (first.at === one.at && first.id < one.id)) ? first : one), undefined)
    const step = hands[0] ?? Infinity
    if (step <= Math.min(next, timer?.at ?? Infinity)) {
      now = Math.max(now, step)
      hands.shift()
      hand.moving = hands.length > 0
      steps++
      meshes[0].position.y += 0.5
    } else if (timer && timer.at <= next) {
      now = Math.max(now, timer.at)
      timers = timers.filter((one) => one !== timer)
      timer.run()
    } else {
      // A picture keeps to the screen's own times, also where it comes late.
      const began = next + Math.max(0, Math.floor((now - next) / picture)) * picture
      now = Math.max(now, began)
      next = began + picture
      const mine = asked
      asked = []
      system.frame()
      scene.updateMatrixWorld()
      ;(scene.onBeforeRender as unknown as () => void)()
      now += drawing
      for (const run of mine) run(began)
    }
    await turnOfTasks()
    if (system.bvhBuilds > builds) {
      builds = system.bvhBuilds
      if (begunWith >= inTheStop) came = now
    }
  }
  expect(system.lastError).toBeNull()
  release()
  system.dispose()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  return came
}

it.each([
  ['60', 1000 / 60, 3],
  ['200', 5, 2],
])('the light of a stop of 0.25 s in a pull comes at most 0.25 s later than if nothing waited, at %s pictures a second', async (_, picture, drawing) => {
  const before = await lightOfTheStop(picture, drawing, false)
  const after = await lightOfTheStop(picture, drawing, true)
  // Before the hand is still again: it is the light of the stop, not of the end.
  expect(before).toBeLessThan(LET_GO)
  expect(after - before).toBeLessThanOrEqual(250)
  // And it does wait.
  expect(after - before).toBeGreaterThan(50)
})
