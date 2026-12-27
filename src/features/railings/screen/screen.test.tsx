// v36 (SPEC v36 rule 14): the freestanding screen. Its face is the line unfolded; each segment draws its stretch with
// the cells centred on the line; its copies and an unseen box per segment select it; the walker meets a box per
// segment; the tool and the card make one with the Slats pattern; and it travels as railings do.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { InstancedMesh, Matrix4, Mesh, Raycaster, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { copyText, parseClip } from '../../../core/clipboard'
import { GROUND_LEVEL_ID, LOT_DEFAULT, SCREEN_MAX } from '../../../core/constants'
import { emptyDoc } from '../../../core/doc'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { extractGroup, insertClip } from '../../../core/group'
import { parapetsOf } from '../../../core/parapets'
import { pickOf } from '../../../core/pick'
import { docText, parseDoc } from '../../../core/save'
import { carryStanding } from '../../../core/standing'
import { useHouse } from '../../../core/store'
import type { FacadePattern, FloorShape, HouseDoc, Railing, RoofShape } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { houseView } from '../../../core/view'
import { giMeshes } from '../../../scene/gi/giSource'
import { meetings } from '../../../scene/walk/meets'
import { presetNamed } from '../../facade/card/presets'
import { mountScene, type Rig } from '../../walls/testRig'
import { commitRailingEdit, movePoint, moveWhole } from '../railingDrag'
import { useRailingDraft } from '../railingDraft'
import { pointAlong, shortenToLot } from '../../sizes/typedSize'
import { editRailing, finishRailing } from '../railingEdit'
import { railingBoxes, railingWalls } from '../railingGeometry'
import { freeEdgeRailings } from '../railingPlace'
import { RailingMeshes } from '../RailingMeshes'
import { RailingOptions, SelectedRailingOptions } from '../RailingOptions'
import { clampRailingHeight, SCREEN_HEIGHT } from '../railingKinds'
import { pickedLook, useRailingSettings } from '../railingSettings'
import { segmentMatrix } from './screenDraw'
import { SCREEN_PICK_MIN, screenBoxes, screenDepth, screenFace, screenFacade, screenPattern, screenPush, screenSegments } from './screenFace'
import { layerDepth, outerBoxes } from '../../facade/pattern/outerBoxes'
import { placeCopies } from '../../facade/pattern/placeCopies'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

/** An L: 3 m along +x, then 2 m along +z. */
const L_NODES = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }]
const screen = (over: Partial<Railing> = {}): Railing => ({ id: 's', levelId: GROUND_LEVEL_ID, nodes: L_NODES, kind: 'screen', height: 2.4, finish: DEFAULT_FINISH.steel(), facade: screenFacade(), ...over })
const withPattern = (railing: Railing, change: (pattern: FacadePattern) => FacadePattern): Railing => ({ ...railing, facade: { ...railing.facade!, pattern: change(structuredClone(railing.facade!.pattern!)) } })
const docOf = (...railings: Railing[]): HouseDoc => ({ ...emptyDoc(), railings: Object.fromEntries(railings.map((r) => [r.id, r])) })
const near = (a: { x: number; y: number; z: number }, b: [number, number, number]) => [a.x, a.y, a.z].forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: GROUND_LEVEL_ID })
  useRailingSettings.setState({ look: 'plain-bars', height: 1 })
})

describe('a screen’s face (SPEC v36 rule 14)', () => {
  it('is its line unfolded: as long as its segments put together, as high as the railing, no openings', () => {
    expect(screenFace(screen())).toEqual({ length: 5, height: 2.4, openings: [] })
    expect(screenSegments(L_NODES).map(({ s0, s1 }) => [s0, s1])).toEqual([[0, 3], [3, 5]])
    // A segment of no length draws nothing and takes no stretch.
    expect(screenSegments([L_NODES[0], L_NODES[1], L_NODES[1], L_NODES[2]]).map(({ s0, s1 }) => [s0, s1])).toEqual([[0, 3], [3, 5]])
  })

  it('a new screen carries the Slats preset; a railing that is no screen has no screen pattern', () => {
    const preset = presetNamed('Slats')
    expect(preset && 'make' in preset && screenFacade().pattern).toEqual(preset && 'make' in preset ? preset.make().pattern : null)
    expect(screenPattern(screen())?.preset).toBe('Slats')
    expect(screenPattern({ ...screen(), kind: 'bars' })).toBeNull()
  })

  it('each segment’s frame lays its stretch of the face along it, the cells centred on the line, never mirrored', () => {
    const [first, second] = screenSegments(L_NODES)
    const d = 0.1
    const m = segmentMatrix(second, 1, d)
    expect(m.determinant()).toBeCloseTo(1, 9)
    // Face x 3 (the joint), the cell's middle depth (d / 2): the corner, on the line, at the foot.
    near(new Vector3(3, 0, d / 2).applyMatrix4(m), [3, 1, 0])
    // Face x 5, the top, the cells' back (z 0): the end, half the depth to the segment's out (-x for a run along +z).
    near(new Vector3(5, 2.4, 0).applyMatrix4(m), [3.05, 3.4, 2])
    near(new Vector3(1.5, 0, d / 2).applyMatrix4(segmentMatrix(first, 0, d)), [1.5, 0, 0])
  })

  it('has one pick box per segment, centred on the line, the cell’s depth thick (never under 5 cm), and no posts or rails', () => {
    const boxes = screenBoxes(screen())
    expect(boxes.map(({ x, y, z, length, height }) => [x, y, z, length, height])).toEqual([
      [1.5, 1.2, 0, 3, 2.4],
      [3, 1.2, 1, 2, 2.4],
    ])
    expect(boxes.every((box) => box.thickness === Math.max(screenFacade().pattern!.cell.d, SCREEN_PICK_MIN))).toBe(true)
    const deep = withPattern(screen(), (p) => ({ ...p, cell: { ...p.cell, d: 0.3 } }))
    expect(screenBoxes(deep)[0].thickness).toBeCloseTo(0.3, 9)
    expect(railingBoxes(screen())).toEqual([])
  })
})

describe('the walker meets a screen (decision 7)', () => {
  const widths = (railing: Railing) => railingWalls(railing.nodes, railing.kind, railing).map(([a, , , d]) => Math.hypot(a.x - d.x, a.z - d.z))

  it('as one box per segment, the cell’s depth and twice its largest push thick, centred on the line', () => {
    const plain = screen()
    expect(widths(plain)).toHaveLength(2)
    widths(plain).forEach((w) => expect(w).toBeCloseTo(0.05, 9))
    const pushed = withPattern(screen(), (p) => ({ ...p, cell: { ...p.cell, d: 0.12 }, rules: [{ property: 'push', driver: { kind: 'constant', value: 1 }, min: 0, max: 0.1, ease: 'linear' }] }))
    widths(pushed).forEach((w) => expect(w).toBeCloseTo(0.12 + 0.2, 9))
    const [first] = railingWalls(pushed.nodes, 'screen', pushed)
    // Centred: 0.16 to each side of the line z = 0.
    expect(first.map((p) => +p.z.toFixed(9)).sort()).toEqual([-0.16, -0.16, 0.16, 0.16])
  })

  it('never thinner than a blocker, even with no pattern', () => {
    widths({ ...screen(), facade: undefined }).forEach((w) => expect(w).toBeCloseTo(0.05, 9))
  })

  it('the walker’s blockers gain one per segment, full height', () => {
    const none = meetings(emptyDoc()).blockers.length
    expect(meetings(docOf(screen())).blockers.length).toBe(none + 2)
  })
})

describe('making a screen (decision 1)', () => {
  it('the tool picks Screen at 2.4 m; another kind after it comes down to its own maximum', () => {
    expect(SCREEN_HEIGHT).toBe(2.4)
    expect(pickedLook({ look: 'plain-bars', height: 1 }, 'plain-screen')).toEqual({ look: 'plain-screen', height: 2.4 })
    expect(pickedLook({ look: 'plain-screen', height: 4 }, 'plain-screen')).toEqual({ look: 'plain-screen', height: 4 })
    expect(pickedLook({ look: 'plain-screen', height: 4 }, 'plain-bars')).toEqual({ look: 'plain-bars', height: 1.5 })
    expect(clampRailingHeight(7, 'screen')).toBe(SCREEN_MAX)
    expect(clampRailingHeight(0.1, 'screen')).toBe(0.3)
  })

  it('a screen drawn with the tool carries Slats at once, one undo step', () => {
    useRailingSettings.setState(pickedLook(useRailingSettings.getState(), 'plain-screen'))
    expect(finishRailing(L_NODES)).toBe(true)
    const [made] = Object.values(useHouse.getState().doc.railings)
    expect(made).toMatchObject({ kind: 'screen', height: 2.4, nodes: L_NODES })
    expect(made.facade).toEqual(screenFacade())
    expect(useHouse.getState().past.at(-1)?.label).toBe('Railing')
    useHouse.getState().undo()
    expect(useHouse.getState().doc.railings).toEqual({})
  })

  it('turned into a screen in its card a railing gets Slats; turned back it keeps the layer and draws as its kind', () => {
    useHouse.getState().load(docOf(screen({ id: 'r', kind: 'bars', height: 1, facade: undefined })))
    editRailing('r', { kind: 'screen' })
    expect(useHouse.getState().doc.railings.r.facade).toEqual(screenFacade())
    editRailing('r', { kind: 'picket' })
    const back = useHouse.getState().doc.railings.r
    expect(back.kind).toBe('picket')
    expect(back.facade).toEqual(screenFacade())
    expect(railingBoxes(back).length).toBeGreaterThan(0)
    // A pattern it already has is kept when it becomes a screen again.
    const fins = presetNamed('Fins')!
    useHouse.getState().commit('Fins', (draft) => void (draft.railings.r.facade = 'make' in fins ? fins.make() : undefined))
    editRailing('r', { kind: 'screen', height: 5 })
    expect(useHouse.getState().doc.railings.r).toMatchObject({ kind: 'screen', height: 5 })
    expect(useHouse.getState().doc.railings.r.facade?.pattern?.preset).toBe('Fins')
  })

  it('is never made by railings on free edges', () => {
    const floor = { id: 'f', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }], finish: { kind: 'oak', color: 'chalk' }, height: 1.2, sideFinish: { kind: 'plaster', color: 'chalk' } } as FloorShape
    const made = freeEdgeRailings({ ...emptyDoc(), floors: { f: floor } }, { kind: 'floor', id: 'f' }, () => 'n')
    expect(made.length).toBeGreaterThan(0)
    expect(made.every((r) => r.kind !== 'screen')).toBe(true)
  })
})

/** A server render sees each store's first state: the states as they are now are lent to it for the render. */
function markup(element: ReactElement): string {
  const stores = [useHouse, useUI, useRailingSettings] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  try {
    return renderToStaticMarkup(element)
  } finally {
    restore.forEach((undo) => undo())
  }
}

describe('the railing cards for a screen (decision 6)', () => {
  it('the tool offers Screen last, after the fences', () => {
    const html = markup(<RailingOptions />)
    const labels = [...html.matchAll(/class="option-button[^"]*"[^>]*>([^<]+)</g)].map((m) => m[1])
    // v42 (SPEC v42 R6): the Mode row (Points, Edge) comes first.
    expect(labels.slice(0, 10)).toEqual(['Points', 'Edge', 'Bars', 'Glass', 'Solid', 'Picket', 'Slatted', 'Panel', 'Wire', 'Screen'])
  })

  it('a selected screen shows its height (to 6 m) and its pattern card, no finish and no glass', () => {
    useHouse.getState().load(docOf(screen()))
    useUI.setState({ selection: { kind: 'railing', id: 's' } })
    const html = markup(<SelectedRailingOptions />)
    for (const text of ['Height', '2.40 m', 'aria-label="Pattern: Slats"', 'Edit cell', 'Add rule']) expect(html).toContain(text)
    for (const text of ['Gap', 'At openings', 'finish-picker']) expect(html).not.toContain(text)
    // The same card for bars keeps its finish picker, and shows no pattern.
    useHouse.getState().load(docOf(screen({ kind: 'bars', height: 1 })))
    useUI.setState({ selection: { kind: 'railing', id: 's' } })
    const bars = markup(<SelectedRailingOptions />)
    expect(bars).not.toContain('Edit cell')
    expect(bars).toContain('finish-picker')
  })
})

describe('a screen travels as railings do (decision 9)', () => {
  it('copy and paste, a save and its reading keep its pattern', () => {
    const doc = docOf(screen())
    const parsed = parseClip(copyText(doc, [{ kind: 'railing', id: 's' }])!.text)
    expect(parsed && 'clip' in parsed && parsed.clip.railings).toEqual([screen()])
    const read = parseDoc(docText(doc)) as HouseDoc
    expect(read.railings.s).toEqual(screen())
  })

  it('move, turn and mirror carry its pattern’s numbers unchanged', () => {
    const moved = moveWhole(screen(), 2, 1)
    expect(moved.facade).toEqual(screen().facade)
    expect(moved.nodes[0]).toEqual({ x: 2, z: 1 })
    const doc = docOf(screen())
    for (const placement of [{ centre: { x: 0, z: 0 }, angle: 90 }, { centre: { x: 0, z: 0 }, mirror: 'z' as const }]) {
      const res = insertClip(doc, extractGroup(doc, [{ kind: 'railing', id: 's' }]).clip, placement, { replace: true }) as { doc?: HouseDoc }
      const placed = res.doc!.railings.s
      expect(placed.kind).toBe('screen')
      expect(placed.facade).toEqual(screen().facade)
      expect(placed.nodes).toHaveLength(3)
    }
  })

  it('each copy of a repeat is a screen with its pattern, drawn and walked', () => {
    const doc = { ...docOf(screen()), repeats: { p: { id: 'p', members: [{ kind: 'railing' as const, id: 's' }], along: { x: 0, y: 0, z: 4 }, count: 3 } } }
    const shown = Object.values(houseView(doc).railings)
    expect(shown).toHaveLength(3)
    for (const copy of shown) expect(copy).toMatchObject({ kind: 'screen', facade: screen().facade })
    expect(meetings(doc).blockers.length).toBe(meetings(emptyDoc()).blockers.length + 6)
  })

  it('stands like a fence: carried by the platform it stands on, and by a flat roof’s top it stands on', () => {
    const floor = { id: 'f', levelId: GROUND_LEVEL_ID, nodes: [{ x: -1, z: -1 }, { x: 5, z: -1 }, { x: 5, z: 4 }, { x: -1, z: 4 }], finish: { kind: 'oak', color: 'chalk' }, height: 0.5, sideFinish: { kind: 'plaster', color: 'chalk' } } as FloorShape
    const doc: HouseDoc = { ...docOf(screen({ base: 0.5 }), { ...screen({ base: 0.5 }), id: 'p', kind: 'picket', height: 1 }), floors: { f: floor } }
    useHouse.getState().load(doc)
    useHouse.getState().commit('Raise', (draft) => {
      draft.floors.f.height = 0.8
      carryStanding(draft, 'f', 0.5)
    })
    const after = useHouse.getState().doc.railings
    expect(after.s.base).toBeCloseTo(0.8, 9)
    expect(after.p.base).toBeCloseTo(0.8, 9)
  })

  it('a flat roof counts a screen standing on its top among the railings it carries, as it does a fence', () => {
    const nodes = [{ x: -1, z: -1 }, { x: 5, z: -1 }, { x: 5, z: 4 }, { x: -1, z: 4 }]
    const roof = { id: 'roof', levelId: GROUND_LEVEL_ID, nodes, bulges: nodes.map(() => 0), style: 'flat', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true, overhangs: nodes.map(() => 0), baseOffset: 0, slabThickness: 0.2, slopes: { kind: 'shingle', color: 'sage' }, ends: { kind: 'plaster', color: 'chalk' } } as RoofShape
    const doc: HouseDoc = { ...emptyDoc(), roofs: { roof } }
    const top = 2.6
    doc.railings = { s: screen({ base: top }), p: { ...screen({ base: top }), id: 'p', kind: 'picket', height: 1 } }
    expect(parapetsOf(doc, roof, top).sort()).toEqual(['p', 's'])
  })
})

describe('a screen as drawn (SPEC v36 rules 7, 9 and 14)', () => {
  async function mount(doc: HouseDoc): Promise<Rig> {
    useHouse.getState().load(doc)
    return mountScene(<RailingMeshes />)
  }
  const meshes = (rig: Rig) => rig.find((o): o is Mesh => o instanceof Mesh)
  const picks = (rig: Rig) => meshes(rig).filter((m) => m.name === 'screen-pick')

  it('draws its pattern on each segment, at once, with no posts or rails; Bounced light traces the copies, not the pick boxes', async () => {
    const rig = await mount(docOf(screen()))
    const parts = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name.startsWith('screen:s:'))
    expect(new Set(parts.map((m) => m.name))).toEqual(new Set(['screen:s:0:part0', 'screen:s:1:part0']))
    expect(parts.every((m) => m.count > 0 && m.castShadow && m.receiveShadow)).toBe(true)
    expect(picks(rig)).toHaveLength(2)
    expect(picks(rig).every((m) => !m.castShadow && !(m.material as { visible: boolean }).visible)).toBe(true)
    const root = parts[0].parent!.parent!.parent!
    const traced = giMeshes(root)
    expect(parts.every((m) => traced.includes(m))).toBe(true)
    expect(picks(rig).some((m) => traced.includes(m))).toBe(false)
    await rig.unmount()
  })

  it('its copies stand centred on its line, on both segments', async () => {
    const rig = await mount(docOf(screen()))
    for (const [name, axis] of [['screen:s:0:part0', 'z'], ['screen:s:1:part0', 'x']] as const) {
      const mesh = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === name)[0]
      const matrix = new Matrix4()
      mesh.getMatrixAt(0, matrix)
      const centre = new Vector3().setFromMatrixPosition(matrix.premultiply(mesh.matrixWorld))
      // A Slats blade is the cell's depth: its middle on the line (z 0 for the first run, x 3 for the second).
      expect(centre[axis]).toBeCloseTo(axis === 'z' ? 0 : 3, 6)
    }
    await rig.unmount()
  })

  it('a click on a copy selects the railing; a copy is tagged as the railing’s, as a wall’s copies are their wall’s', async () => {
    const rig = await mount(docOf(screen()))
    const part = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'screen:s:0:part0')[0]
    expect(pickOf(part)).toMatchObject({ selection: { kind: 'railing', id: 's' }, part: 'body' })
    await rig.click([1.5, 2.4, 0])
    expect(useUI.getState().selection).toEqual({ kind: 'railing', id: 's' })
    await rig.unmount()
  })

  it('a screen with no parts in its cell draws nothing, yet its pick boxes select it', async () => {
    const empty = withPattern(screen(), (p) => ({ ...p, cell: { ...p.cell, parts: [] } }))
    const rig = await mount(docOf(empty))
    expect(rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)).toHaveLength(0)
    await rig.click([1.5, 2.4, 0])
    expect(useUI.getState().selection).toEqual({ kind: 'railing', id: 's' })
    await rig.unmount()
  })

  it('Measure meets its copies’ outer boxes, never its pick boxes', async () => {
    useUI.setState({ tool: 'measure' })
    const rig = await mount(docOf(screen()))
    const ray = new Raycaster(new Vector3(1.5, 1.2, -5), new Vector3(0, 0, 1))
    const box = picks(rig)[0]
    expect(ray.intersectObject(box, false)).toEqual([])
    const part = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'screen:s:0:part0')[0]
    const hits = ray.intersectObject(part, false)
    expect(hits.length).toBeGreaterThan(0)
    // The outer box's near face: half the cell's depth before the line.
    expect(hits[0].point.z).toBeCloseTo(-screenFacade().pattern!.cell.d / 2, 6)
    await rig.unmount()
  })
})

/** A constant push on every copy (metres; negative is back behind the line). */
const pushedBy = (push: number, railing = screen()) =>
  withPattern(railing, (p) => ({ ...p, rules: [{ property: 'push', driver: { kind: 'constant', value: 1 }, min: 0, max: push, ease: 'linear' }] }))

describe('cells pushed back or out (v36 E2 review)', () => {
  const D = screenFacade().pattern!.cell.d

  it('the walker box encloses cells pushed back behind the line (the reviewer’s case: Slats, push −0.5)', () => {
    const r = pushedBy(-0.5)
    const copies = placeCopies(r.facade!.pattern!, screenFace(r))
    expect(Math.min(...copies.map((c) => c.push))).toBeCloseTo(-0.5, 9)
    expect(screenPush(r.facade!.pattern!, screenFace(r))).toBeCloseTo(0.5, 9)
    expect(screenDepth(r)).toBeCloseTo(D + 1, 9)
    const [first] = railingWalls(r.nodes, 'screen', r)
    const zs = first.map((p) => p.z)
    // The cells stand from −d/2 + push to d/2 + push across the first segment (its out is +z).
    expect(Math.min(...zs)).toBeLessThanOrEqual(-D / 2 - 0.5 + 1e-9)
    expect(Math.min(...zs)).toBeCloseTo(-0.525, 9)
  })

  it('cells pushed out are enclosed the same way, on the other side', () => {
    const r = pushedBy(0.3)
    const [first] = railingWalls(r.nodes, 'screen', r)
    expect(Math.max(...first.map((p) => p.z))).toBeCloseTo(D / 2 + 0.3, 9)
  })

  it('the pick box is as thick as the walker’s: it encloses the pushed cells', () => {
    expect(screenBoxes(pushedBy(-0.5)).map((b) => b.thickness)).toEqual([D + 1, D + 1].map((v) => expect.closeTo(v, 9)))
    expect(screenBoxes(screen()).map((b) => b.thickness)).toEqual([SCREEN_PICK_MIN, SCREEN_PICK_MIN])
  })

  async function mount(doc: HouseDoc): Promise<Rig> {
    useHouse.getState().load(doc)
    return mountScene(<RailingMeshes />)
  }
  const firstCopy = (rig: Rig) => {
    const part = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'screen:s:0:part0')[0]
    const m = new Matrix4()
    part.getMatrixAt(0, m)
    return { part, centre: new Vector3().setFromMatrixPosition(m.premultiply(part.matrixWorld)) }
  }

  it('Measure’s first hit is at the pushed-back copy, not in the air before it (the reviewer’s case)', async () => {
    useUI.setState({ tool: 'measure' })
    const rig = await mount(docOf(pushedBy(-0.5)))
    const { part, centre } = firstCopy(rig)
    expect(centre.z).toBeCloseTo(-0.5, 6)
    const hits = new Raycaster(new Vector3(centre.x, centre.y, 5), new Vector3(0, 0, -1)).intersectObject(part, false)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].point.z).toBeCloseTo(centre.z + D / 2, 6)
    expect(hits[0].point.z).toBeCloseTo(-0.475, 6)
    // From behind, the first hit is the copy's back.
    const back = new Raycaster(new Vector3(centre.x, centre.y, -5), new Vector3(0, 0, 1)).intersectObject(part, false)
    expect(back[0].point.z).toBeCloseTo(-0.525, 6)
    await rig.unmount()
  })

  it('a click on a pushed-back copy selects the screen', async () => {
    const rig = await mount(docOf(pushedBy(-0.5)))
    const { centre } = firstCopy(rig)
    await rig.click([centre.x, centre.y, centre.z + D / 2])
    expect(useUI.getState().selection).toEqual({ kind: 'railing', id: 's' })
    await rig.unmount()
  })

  it('a wall’s layer is as before: cells pushed back go into the wall, its outer boxes start at the face', () => {
    const pattern = pushedBy(-0.5).facade!.pattern!
    const face = { length: 3, height: 2.4, openings: [] }
    const copies = placeCopies(pattern, face)
    expect(layerDepth(pattern, copies, 0)).toBe(0.005)
    const boxes = outerBoxes(pattern, face, copies, 0)
    expect(boxes).toEqual([{ x0: 0, x1: 3, y0: 0, y1: 2.4, depth: 0.005 }])
    expect(boxes[0]).not.toHaveProperty('back')
  })
})

describe('a screen of no length is refused (v36 E2 review)', () => {
  const spot = { x: 1, z: 1 }

  it('the tool refuses to finish a screen whose points are all in one spot, as it refuses one point, and keeps the draft', () => {
    useRailingSettings.setState({ look: 'plain-screen', height: SCREEN_HEIGHT })
    useRailingDraft.setState({ points: [spot, { ...spot }] })
    expect(finishRailing([spot, { ...spot }])).toBe(false)
    expect(useHouse.getState().doc.railings).toEqual({})
    expect(useRailingDraft.getState().points).toHaveLength(2)
    // A railing of another kind is as before.
    useRailingSettings.setState({ look: 'plain-bars', height: 1 })
    expect(finishRailing([spot, { ...spot }])).toBe(true)
  })

  it('a typed length shortened to nothing at the lot’s edge cannot make one either', () => {
    useRailingSettings.setState({ look: 'plain-screen', height: SCREEN_HEIGHT })
    const edge = { x: LOT_DEFAULT / 2, z: 0 }
    const typed = shortenToLot({ lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }, edge, pointAlong(edge, { x: edge.x + 5, z: 0 }, 2))
    expect(Math.hypot(typed.x - edge.x, typed.z - edge.z)).toBeLessThan(1e-9)
    expect(finishRailing([edge, typed])).toBe(false)
    expect(useHouse.getState().doc.railings).toEqual({})
  })

  it('a node dragged onto the other end commits nothing; a drag that leaves it a length commits', () => {
    const two = screen({ nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }] })
    useHouse.getState().load(docOf(two))
    const pressedOn = useHouse.getState().doc
    expect(commitRailingEdit('Move railing point', pressedOn, movePoint(two, 1, { x: 0, z: 0 }))).toBe(false)
    expect(useHouse.getState().doc.railings.s.nodes).toEqual(two.nodes)
    // With a third node the line keeps a length: allowed (the segment of no length is left out).
    const three = screen()
    useHouse.getState().load(docOf(three))
    expect(commitRailingEdit('Move railing point', useHouse.getState().doc, movePoint(three, 1, L_NODES[0]))).toBe(true)
  })

  it('a railing of no length is not turned into a screen', () => {
    useHouse.getState().load(docOf(screen({ kind: 'bars', height: 1, facade: undefined, nodes: [spot, { ...spot }] })))
    const steps = useHouse.getState().past.length
    editRailing('s', { kind: 'screen' })
    expect(useHouse.getState().doc.railings.s.kind).toBe('bars')
    expect(useHouse.getState().past.length).toBe(steps)
  })
})
