// The street in a real R3F scene (SPEC v23 S1, S2, v53): drawn only with a context, as a few meshes and its plants,
// scenery, never picked.
import { Color, CustomBlending, Mesh, OneFactor, Raycaster, Vector3, ZeroFactor, type MeshBasicMaterial, type MeshStandardMaterial, type Object3D } from 'three'
import { useFrame } from '@react-three/fiber'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, StreetContext, StreetStyle } from '../../core/types'
import { useClayStore } from '../../core/clay'
import { useLookStore } from '../../core/look'
import { useSunSettings } from '../../core/sunSettings'
import { useUI } from '../../core/ui'
import { NO_MARK } from '../../scene/atmosphere/glow'
import { UNTRACED } from '../../scene/gi/giSource'
import { houseBounds } from '../../scene/sky/sunLight'
import { HULL_LAYER, STREET_LAYER } from '../../scene/sky/streetShadow'
import { referenceHouses } from '../../dev/referenceHouses'
import { stubCanvas } from '../finishes/canvasStub'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { setAheadCompiler } from '../../scene/gi/shapesAhead'
import { useHaze } from '../../scene/atmosphere/haze'
import { PALETTES } from './neighbours/paints'
import { isMaking, useStanding } from './standing'
import { StreetLayer } from './StreetLayer'
import { useStreetTextures } from './streetTextures'

let rig: Rig | null = null

const inScenery = (object: Object3D): boolean => {
  for (let at: Object3D | null = object; at; at = at.parent) if (at.userData.scenery) return true
  return false
}

/** Everything of the street that is drawn, its wires' lines too, which are no mesh. */
const isDrawn = (o: Object3D): o is Mesh => 'geometry' in o && inScenery(o)

/** v52: the plants are drawn one by one: how many differs by street. */
const isTree = (m: Mesh) => m.material === PLANT_MATERIAL
const treesOf = (meshes: Mesh[]) => meshes.filter(isTree)
const built = (meshes: Mesh[]) => meshes.filter((m) => !isTree(m))

async function open(withContext: boolean, style?: StreetStyle) {
  const doc: HouseDoc = emptyDoc()
  if (withContext) doc.site = { ...doc.site, context: { streets: ['top', 'left'], seed: 9, wind: 270, ...(style ? { style } : {}) } }
  useHouse.getState().load(doc)
  rig = await mountScene(<StreetLayer />)
  return rig.find((o): o is Mesh => isMesh(o) && inScenery(o))
}

/** Runs frames until the street that was asked for is there. One that never comes is a failure. */
async function untilThere(eachFrame?: () => void) {
  for (let i = 0; i < 2000 && (isMaking() || useStanding.getState().coming || useStanding.getState().next); i += 1) {
    await rig!.frame()
    eachFrame?.()
  }
  expect([isMaking(), useStanding.getState().coming, useStanding.getState().next]).toEqual([false, false, null])
}

beforeEach(() => {
  stubCanvas()
  useUI.setState({ cameraMode: 'orbit' })
})

const sunAtStart = { day: useSunSettings.getState().day, hour: useSunSettings.getState().hour }

afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
  useLookStore.setState({ look: 'classic' })
  useClayStore.setState({ clay: 'on' })
  useSunSettings.setState(sunAtStart)
})

describe('StreetLayer', () => {
  it('draws nothing without a context', async () => {
    expect(await open(false)).toHaveLength(0)
  })

  it('draws the ground (4 bands), the carriageway, sidewalks, kerb, driveways, the houses in two meshes, their poles and the plants', async () => {
    const meshes = await open(true)
    expect(built(meshes)).toHaveLength(11)
    expect(treesOf(meshes).length).toBeGreaterThan(5)
    // in Classic they cast their own shadows; none is traced, which in the New look the hull is for them
    expect(new Set(meshes.filter((m) => m.castShadow))).toEqual(new Set([...built(meshes).slice(-3), ...treesOf(meshes)]))
    expect(meshes.every((m) => m.receiveShadow)).toBe(true)
    for (const m of meshes.filter((m) => m.castShadow)) expect(m.userData[UNTRACED]).toBe(true)
    // the ground and the road surfaces are traced
    for (const m of meshes.slice(0, 8)) expect(m.userData[UNTRACED]).toBeUndefined()
  })

  it('is never hit by a ray, and stays out of the shadow fit', async () => {
    await open(true, 'japanese')
    // everything that could be hit, the tight street's wires among it, from over its own middle
    const all = rig!.find(isDrawn)
    expect(all.filter((o) => !isMesh(o))).toHaveLength(1)
    for (const mesh of all) {
      mesh.geometry.computeBoundingSphere()
      const at = mesh.geometry.boundingSphere!.center.clone().add(mesh.position)
      const ray = new Raycaster(at.clone().setY(50), new Vector3(0, -1, 0))
      ray.params.Line.threshold = 40
      const hits: never[] = []
      mesh.raycast(ray, hits)
      expect(hits).toHaveLength(0)
    }
    const meshes = all.filter(isMesh)
    // the layer's group is the scenery mark houseBounds skips
    const group = meshes[0].parent!
    expect(group.userData.scenery).toBe(true)
    expect(meshes.every((m) => m.parent === group)).toBe(true)
    expect(houseBounds(group).isEmpty()).toBe(true)
  })

  it('draws the tight street with its wires, which cast nothing, on poles higher than the lamps\' own', async () => {
    // the poles are the last of what casts but the plants, and stand on the ground
    const high = (meshes: Mesh[]) => built(meshes).filter((m) => m.castShadow)[2].geometry.boundingSphere!.center.y * 2
    expect(high(await open(true))).toBeCloseTo(6)
    await rig!.unmount()
    const meshes = await open(true, 'japanese')
    expect(high(meshes)).toBeCloseTo(9.4)
    expect(built(meshes)).toHaveLength(12)
    expect(built(meshes).filter((m) => m.castShadow)).toHaveLength(3)
  })

  it('paints the houses, the poles and the wires in clay, or with the two quiet tones let in, on the same shapes (SPEC v53 rules 10, 20)', async () => {
    // the tight street, whose poles are of paints that differ between the two
    const meshes = await open(true, 'japanese')
    const houses = meshes.filter((m) => m.castShadow && !isTree(m))
    const wires = () => rig!.find(isDrawn).filter((o) => !o.castShadow && !o.receiveShadow).map((o) => `#${(o.material as MeshStandardMaterial).color.getHexString()}`)
    const shades = () => houses.map((m) => {
      const at = m.geometry.getAttribute('color')
      return new Set(Array.from({ length: at.count }, (_, i) => `#${new Color(at.getX(i), at.getY(i), at.getZ(i)).getHexString()}`))
    })
    const shapes = houses.map((m) => m.geometry)
    const clay = shades()
    clay.forEach((shown) => shown.forEach((shade) => expect(Object.values(PALETTES.clay)).toContain(shade)))
    expect(wires()).toEqual([PALETTES.clay.dark, PALETTES.clay.dark])
    await act(async () => useClayStore.setState({ clay: 'off' }))
    const colour = shades()
    colour.forEach((shown) => shown.forEach((shade) => expect(Object.values(PALETTES.colour)).toContain(shade)))
    expect(wires()).toEqual([PALETTES.colour.dark, PALETTES.colour.dark])
    // the walls, and the poles; the glass is one of the paints both have alike
    expect(colour[0]).not.toEqual(clay[0])
    expect(colour[2]).not.toEqual(clay[2])
    expect(houses.map((m) => m.geometry)).toEqual(shapes)
    for (const m of houses) expect((m.material as MeshStandardMaterial).vertexColors).toBe(true)
  })

  it('draws another street when its kind or its seed changes, letting go of the old one, and the same one at another wind (SPEC v53 rule 3)', async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 0 })
    await open(true)
    const drawn = () => rig!.find(isDrawn).map((o) => o.geometry)
    // the plants are grown once and kept; the ground is our lot's
    const ofStreet = () => rig!.find(isDrawn).filter((o) => !isTree(o)).slice(4).map((o) => o.geometry)
    const press = async (change: Partial<StreetContext>) => {
      await act(async () => useHouse.getState().commit('Site', (draft) => void Object.assign(draft.site.context!, change)))
      await untilThere()
    }
    const before = drawn()
    await press({ wind: 90 })
    expect(useHouse.getState().doc.site.context!.wind).toBe(90)
    expect(drawn()).toEqual(before)
    for (const change of [{ style: 'dutch' }, { seed: 10 }] as const) {
      const old = ofStreet()
      const gone = new Set<unknown>()
      old.forEach((geometry) => geometry.addEventListener('dispose', () => gone.add(geometry)))
      await press(change)
      const now = ofStreet()
      // the houses, their glass, hull and poles, and at night the lit panes, the lamps and their light
      expect(now.length).toBeGreaterThan(11)
      expect(now.filter((geometry) => old.includes(geometry)), JSON.stringify(change)).toEqual([])
      expect(old.filter((geometry) => !gone.has(geometry)), JSON.stringify(change)).toEqual([])
    }
  })

  describe('while a street is being made (v57)', () => {
    const change = (context: Partial<StreetContext> | null) =>
      act(async () =>
        useHouse.getState().commit('Site', (draft) => {
          if (context) draft.site.context = { streets: ['top', 'left'], seed: 9, wind: 270, ...draft.site.context, ...context }
          else delete draft.site.context
        }),
      )
    /** A press, and the first of the pictures in which it is worked on. */
    const begin = async (context: Partial<StreetContext>) => {
      await change(context)
      await rig!.frame()
      expect(isMaking()).toBe(true)
    }
    /** A mesh that is only being set up has a count of nought: three draws nothing of it. */
    const isShown = (object: Object3D) => {
      if ((object as Mesh).count === 0) return false
      for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false
      return true
    }
    const drawn = () => rig!.find(isDrawn).filter(isShown).map((o) => o.geometry)
    /** All that is drawn, down to each number of it, and where it stands. */
    const looks = () =>
      rig!.find(isDrawn).filter(isShown).map(({ geometry, position, rotation }) => [
        ...position.toArray(), rotation.y, ...Object.values(geometry.attributes).map((at) => Array.from(at.array).join()), geometry.index && Array.from(geometry.index.array).join(),
      ])
    /** The same house, opened with its street as it now is. */
    const opened = async () => {
      const doc = structuredClone(useHouse.getState().doc)
      await rig!.unmount()
      useHouse.getState().load(doc)
      rig = await mountScene(<StreetLayer />)
      expect(isMaking()).toBe(false)
      return looks()
    }

    it('keeps drawing the one before until the new one is whole: never both, never neither', async () => {
      await open(true)
      const old = drawn()
      await begin({ style: 'japanese', seed: 4 })
      expect(drawn()).toEqual(old)
      const seen: unknown[][] = []
      await untilThere(() => seen.push(drawn()))
      const now = drawn()
      expect(now.length).toBeGreaterThan(11)
      expect(now[0]).not.toBe(old[0])
      const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((one, i) => one === b[i])
      expect(seen.every((one) => same(one, old) || same(one, now))).toBe(true)
    })

    it.each(['suburb', 'dutch', 'japanese', 'village'] as const)('makes the very %s that is made at once, to the last plant', async (style) => {
      useLookStore.setState({ look: 'new' })
      useSunSettings.setState({ day: 172, hour: 0 })
      await open(true, style === 'dutch' ? 'village' : 'dutch')
      await begin({ style, seed: 31 })
      await untilThere()
      const made = looks()
      expect(made.length).toBeGreaterThan(20)
      expect(await opened()).toEqual(made)
    })

    it('drops it for another press, and only that one comes', async () => {
      await open(true)
      const old = drawn()
      await begin({ style: 'dutch' })
      await begin({ style: 'village' })
      expect(drawn()).toEqual(old)
      await untilThere()
      const made = looks()
      expect(await opened()).toEqual(made)
    })

    it('drops it for None, which takes the one before away at once', async () => {
      await open(true)
      await begin({ style: 'dutch' })
      await change(null)
      expect([isMaking(), drawn()]).toEqual([false, []])
      for (let i = 0; i < 20; i += 1) await rig!.frame()
      expect(drawn()).toEqual([])
    })

    it('drops it for Undo: the one before is still there, and was never let go of', async () => {
      await open(true)
      const old = drawn()
      let gone = 0
      old.forEach((geometry) => geometry.addEventListener('dispose', () => (gone += 1)))
      await begin({ style: 'dutch' })
      await act(async () => useHouse.getState().undo())
      expect(isMaking()).toBe(false)
      for (let i = 0; i < 20; i += 1) await rig!.frame()
      expect(drawn()).toEqual(old)
      expect(gone).toBe(0)
    })

    it('drops it for another house, and for a lot of another size: their street is there in the same picture', async () => {
      await open(true)
      await begin({ style: 'dutch' })
      const doc = emptyDoc()
      doc.site = { ...doc.site, context: { streets: ['right'], seed: 2, wind: 0, style: 'village' } }
      await act(async () => useHouse.getState().load(doc))
      expect(isMaking()).toBe(false)
      const loaded = looks()
      expect(await opened()).toEqual(loaded)
      await begin({ style: 'japanese' })
      await act(async () => useHouse.getState().commit('Lot', (draft) => void (draft.lot = { w: 30, d: 26 })))
      expect(isMaking()).toBe(false)
      const sized = looks()
      expect(await opened()).toEqual(sized)
    })

    it('has its street in the first picture when the layer comes back to a house with a history', async () => {
      await open(true)
      await begin({ style: 'dutch' })
      await untilThere()
      const made = looks()
      await rig!.unmount()
      expect(useHouse.getState().canUndo).toBe(true)
      rig = await mountScene(<StreetLayer />)
      expect(isMaking()).toBe(false)
      expect(looks()).toEqual(made)
    })

    it('shows a first one when its shaders are made, the haze with it, and None takes both away', async () => {
      useLookStore.setState({ look: 'new' })
      let ready = () => {}
      const asked: Object3D[][] = []
      setAheadCompiler({ compileShapes: (root) => (asked.push([...root.children]), new Promise<void>((resolve) => (ready = resolve))) })
      let haze = 0
      function Haze() {
        haze = useHaze().density
        return null
      }
      try {
        useHouse.getState().load(emptyDoc())
        rig = await mountScene(<><StreetLayer /><Haze /></>)
        const press = async (style: StreetStyle = 'suburb') => {
          await begin({ style })
          for (let i = 0; i < 2000 && isMaking(); i += 1) {
            await rig!.frame()
            expect([drawn(), haze]).toEqual([[], 0])
          }
          expect(isMaking()).toBe(false)
        }
        await press()
        expect(asked[0].length).toBeGreaterThan(3)
        expect(asked[0].every((mesh) => mesh.layers.isEnabled(0))).toBe(true)
        // None while it waits for them: it never comes
        await change(null)
        await act(async () => ready())
        expect([drawn(), haze]).toEqual([[], 0])
        // another press while it waits: the first one's shaders bring nothing, only its own do
        await press()
        const late = ready
        await press('village')
        await act(async () => late())
        expect([drawn(), haze]).toEqual([[], 0])
        // its shaders made, all else it is drawn with is, and then it is there with all of that
        await act(async () => ready())
        const seen: unknown[][] = []
        await untilThere(() => seen.push([drawn().length, haze]))
        expect(drawn().length).toBeGreaterThan(11)
        expect(haze).toBeGreaterThan(0)
        expect(new Set(seen.map(String))).toEqual(new Set(['0,0', `${drawn().length},${haze}`]))
        await change(null)
        expect([drawn(), haze]).toEqual([[], 0])
      } finally {
        setAheadCompiler(null)
      }
    })

    describe('where its meshes are set up ahead', () => {
      beforeEach(() => {
        useLookStore.setState({ look: 'new' })
        setAheadCompiler({ compileShapes: () => Promise.resolve() })
      })
      afterEach(() => setAheadCompiler(null))

      /** What three meets in a picture: all it has to have the buffers of. */
      const met = () => new Set(rig!.find(isDrawn).filter((object) => {
        for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false
        return true
      }))
      const bare = async () => {
        useHouse.getState().load(emptyDoc())
        rig = await mountScene(<StreetLayer />)
      }

      it('has a first one met by three a few in each picture, all of it before the picture in which it shows', async () => {
        await bare()
        await begin({ style: 'japanese' })
        const pictures: Set<Mesh>[] = []
        await untilThere(() => pictures.push(met()))
        const more = pictures.map((now, i) => [...now].filter((object) => !pictures[i - 1]?.has(object)).length)
        expect(Math.max(...more)).toBeLessThanOrEqual(40)
        expect(more.at(-1)).toBe(0)
        // the lines of its wires among it, which have no count of their own
        expect([...pictures.at(-1)!].filter((object) => !isMesh(object))).toHaveLength(1)
        const made = looks()
        expect(made).toHaveLength(pictures.at(-1)!.size)
        expect(await opened()).toEqual(made)
      })

      it('has them there before anything else looks at what is in the picture, for the light marks what is new in it', async () => {
        const looked: number[] = []
        function Light() {
          useFrame(() => void looked.push(met().size))
          return null
        }
        useHouse.getState().load(emptyDoc())
        rig = await mountScene(<><Light /><StreetLayer /></>)
        await begin({})
        const pictures: number[] = []
        looked.length = 0
        await untilThere(() => pictures.push(met().size))
        // the last picture shows it, which a press brings about: nothing new comes with it
        expect(looked).toEqual(pictures)
        expect(Math.max(...pictures)).toBeGreaterThan(40)
      })

      it('has the plants and the houses another one brings met before it takes the place of the one before, which stands until then', async () => {
        await open(true, 'dutch')
        const old = drawn()
        const before = new Set(old)
        await begin({ style: 'village', seed: 4 })
        const shapes = new Set<unknown>()
        let waited = 0
        let gone = 0
        await untilThere(() => {
          const { next } = useStanding.getState()
          if (!next) return
          waited += 1
          // painted on the way: that is much of the work of a picture too
          expect(next.made.houses.solid.getAttribute('color')).toBeDefined()
          if (waited === 1) next.made.houses.solid.addEventListener('dispose', () => (gone += 1))
          expect(drawn()).toEqual(old)
          met().forEach(({ geometry }) => shapes.add(geometry))
        })
        expect(waited).toBeGreaterThan(0)
        const plants = rig!.find(isDrawn).filter((o): o is Mesh => isMesh(o) && isTree(o)).map(({ geometry }) => geometry)
        expect(plants.filter((geometry) => !before.has(geometry)).length).toBeGreaterThan(5)
        expect(plants.filter((geometry) => !shapes.has(geometry))).toEqual([])
        expect(gone).toBe(0)
        const { houses } = useStanding.getState().standing!.made
        expect(Object.values(houses).filter((geometry) => !shapes.has(geometry) || !geometry.boundingBox || !geometry.boundingSphere)).toEqual([])
        const made = looks()
        expect(await opened()).toEqual(made)
      })

      it.each<[string, () => Promise<void>, boolean]>([
        ['None', () => change(null), false],
        ['Undo', () => act(async () => useHouse.getState().undo()), true],
      ])('drops the next one for %s while its plants are set up', async (_, press, stays) => {
        await open(true, 'dutch')
        const old = drawn()
        await begin({ style: 'village', seed: 4 })
        for (let i = 0; i < 2000 && !useStanding.getState().next; i += 1) await rig!.frame()
        const { made } = useStanding.getState().next!
        let gone = 0
        Object.values(made.houses).forEach((geometry) => geometry.addEventListener('dispose', () => (gone += 1)))
        await press()
        expect(gone).toBe(Object.keys(made.houses).length)
        for (let i = 0; i < 20; i += 1) await rig!.frame()
        expect(drawn()).toEqual(stays ? old : [])
        expect(useStanding.getState().next).toBeNull()
      })
    })
  })

  it('shows a first street all the same when its shaders never come', async () => {
    useLookStore.setState({ look: 'new' })
    setAheadCompiler({ compileShapes: () => new Promise<void>(() => {}) })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      useHouse.getState().load(emptyDoc())
      rig = await mountScene(<StreetLayer />)
      await act(async () => useHouse.getState().commit('Site', (draft) => void (draft.site.context = { streets: ['top'], seed: 9, wind: 0 })))
      for (let i = 0; i < 2000 && isMaking(); i += 1) await rig.frame()
      expect(useStanding.getState().standing?.shown).toBe(false)
      await act(async () => vi.advanceTimersByTime(3000))
      expect(useStanding.getState()).toMatchObject({ coming: false, standing: { shown: true } })
    } finally {
      vi.useRealTimers()
      setAheadCompiler(null)
    }
  })

  it.each([
    ['classic', 'idle', true, 0],
    ['classic', 'loading', true, 0],
    ['new', 'idle', false, 6],
  ] as const)('in %s, its photos %s, a first street shows without them: %s', async (look, status, shown, sentFor) => {
    const before = useStreetTextures.getState()
    const fetched = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', fetched)
    useStreetTextures.setState({ status, maps: null })
    useLookStore.setState({ look })
    setAheadCompiler({ compileShapes: () => Promise.resolve() })
    // The three seconds after which it shows all the same never pass.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      useHouse.getState().load(emptyDoc())
      rig = await mountScene(<StreetLayer />)
      await act(async () => useHouse.getState().commit('Site', (draft) => void (draft.site.context = { streets: ['top'], seed: 9, wind: 0 })))
      for (let i = 0; i < 2000 && isMaking(); i += 1) await rig.frame()
      for (let i = 0; i < 300 && useStanding.getState().coming; i += 1) await rig.frame()
      expect(useStanding.getState().standing?.shown).toBe(shown)
      expect(fetched).toHaveBeenCalledTimes(sentFor)
    } finally {
      vi.useRealTimers()
      setAheadCompiler(null)
      useStreetTextures.setState(before)
    }
  })

  it('leaves the neighbours out of Elevation', async () => {
    useUI.setState({ cameraMode: 'elevation' })
    const meshes = await open(true)
    expect(meshes).toHaveLength(8)
    expect(meshes.some((m) => m.castShadow)).toBe(false)
  })

  it("in the New look casts through copies on the street's own layer, which an edit of the house leaves alone (SPEC v53 rules 1, 3)", async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 15 })
    const meshes = await open(true)
    const casting = meshes.filter((m) => m.castShadow)
    // the houses' walls, their glass, the poles, and every plant
    expect(casting.filter((m) => !isTree(m))).toHaveLength(3)
    expect(casting.filter(isTree)).toHaveLength(treesOf(meshes).length / 2)
    expect(casting.length).toBeGreaterThan(7)
    // bounced light meets the houses' hull, which no camera draws
    const hulls = meshes.filter((m) => m.layers.mask === 1 << HULL_LAYER)
    expect(hulls.map((m) => m.userData[UNTRACED])).toEqual([undefined])
    for (const m of casting) {
      // seen by the street's shadow camera alone, met by no probe
      expect(m.layers.mask).toBe(1 << STREET_LAYER)
      expect(m.userData[UNTRACED]).toBe(true)
      // where the drawn one stands
      const twin = meshes.find((o) => o !== m && o.geometry === m.geometry && o.position.equals(m.position))!
      expect([twin.layers.mask, twin.castShadow, twin.rotation.y]).toEqual([1, false, m.rotation.y])
    }
    // nothing painted on the ground stands for a shadow
    expect(flat(meshes)).toHaveLength(0)
    const drawn = meshes.map((m) => m.geometry)
    await act(async () => {
      useHouse.getState().commit('Wall', (draft) => {
        draft.walls.w9 = { id: 'w9', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 3, z: 0 }, thickness: 0.2, height: 2.7 } as never
      })
    })
    expect(useHouse.getState().doc.walls.w9).toBeDefined()
    // every mesh keeps its geometry (SPEC v23 S1, the doc cloned by the commit notwithstanding)
    rig!.find((o): o is Mesh => isMesh(o) && inScenery(o)).forEach((m, i) => expect(m.geometry, `mesh ${i}`).toBe(drawn[i]))
  })

  const flat = (meshes: Mesh[]) => meshes.filter((m) => (m.material as MeshBasicMaterial).type === 'MeshBasicMaterial')

  it('in the New look at night, draws the lit windows, the lamps and their light (SPEC v51 rule 7)', async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 0 })
    const meshes = await open(true)
    const lit = flat(meshes)
    // the windows, the lamps, and their light on the street's ground, on our lawn and on the driveways
    expect(lit).toHaveLength(5)
    for (const mesh of lit) {
      expect([mesh.castShadow, mesh.receiveShadow, mesh.userData[UNTRACED]]).toEqual([false, false, true])
    }
    // v51: the windows and the lamps are marked to glow (scene/atmosphere/glow.ts), their light on the ground is not.
    const marks = lit.map((m) => m.material as MeshBasicMaterial).map(({ blending, blendSrcAlpha, blendDstAlpha, opacity }) => ({ blending, blendSrcAlpha, blendDstAlpha, opacity }))
    const mark = { blending: CustomBlending, blendSrcAlpha: OneFactor }
    expect(marks).toHaveLength(5)
    expect(marks).toContainEqual({ ...mark, blendDstAlpha: OneFactor, opacity: 1 })
    expect(marks).toContainEqual({ ...mark, blendDstAlpha: ZeroFactor, opacity: 2 })
    expect(marks.filter((one) => one.blendSrcAlpha === ZeroFactor)).toEqual([1, 2, 3].map(() => ({ blending: CustomBlending, ...NO_MARK, opacity: 1 })))
    // The next quarter hour leaves everything lit as it is.
    const drawn = flat(meshes).map((m) => m.geometry)
    await act(async () => useSunSettings.getState().setHour(0.25))
    expect(flat(rig!.find((o): o is Mesh => isMesh(o) && inScenery(o))).map((m) => m.geometry)).toEqual(drawn)
  })

  it("lights our own lawn at its very height, and round the holes its sunken floors make, with the street's light left as it is", async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 0 })
    const grounds = (meshes: Mesh[]) => flat(meshes).filter((m) => (m.material as MeshBasicMaterial).map)
    const whole = grounds(await open(true))
    const heights = (mesh: Mesh) => new Set(Array.from({ length: mesh.geometry.getAttribute('position').count }, (_, i) => mesh.geometry.getAttribute('position').getY(i)))
    expect(heights(whole[1])).toEqual(new Set([0]))
    const [x, z] = [-9, -9]
    const over = (mesh: Mesh) => new Raycaster(new Vector3(x + 0.7, 5, z + 0.3), new Vector3(0, -1, 0)).intersectObject(new Mesh(mesh.geometry), false).filter((hit) => Math.abs(hit.point.y) < 1e-6).length
    expect(over(whole[1])).toBe(1)
    await act(async () => {
      useHouse.getState().commit('Floor', (draft) => {
        const nodes = [{ x: x - 1, z: z - 1 }, { x: x + 1, z: z - 1 }, { x: x + 1, z: z + 1 }, { x: x - 1, z: z + 1 }]
        const { finish, sideFinish } = Object.values(referenceHouses()['split-house'].floors)[0]
        draft.floors.f = { id: 'f', levelId: 'ground', nodes, height: -0.5, finish, sideFinish }
      })
    })
    const holed = grounds(rig!.find((o): o is Mesh => isMesh(o) && inScenery(o)))
    expect(over(holed[1])).toBe(0)
    expect([holed[0].geometry, holed[2].geometry]).toEqual([whole[0].geometry, whole[2].geometry])
  })

  it('under cloud, lights the street at night all the same, and not by day', async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 0, weather: 'overcast' })
    const night = await open(true)
    expect(flat(night)).toHaveLength(5)
    await act(async () => useSunSettings.setState({ hour: 13 }))
    expect(flat(rig!.find((o): o is Mesh => isMesh(o) && inScenery(o)))).toHaveLength(0)
    useSunSettings.setState({ weather: 'clear' })
  })
})
