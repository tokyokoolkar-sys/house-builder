// v38 (SPEC v38 rules 13 and 14): a wrap laid out once over all its faces, and each face's draw of it. The wrap's face
// runs from its earliest stretch start to its latest stretch end in wrap metres; each face draws its stretch (a window,
// up to its own top) on its own line through a frame that maps wrap metres to the level's space. Pure: three's Matrix4.
import { Matrix4 } from 'three'
import { PATTERN_COPIES_MAX } from '../../../core/constants'
import { bottomOf, wallTop } from '../../../core/levels'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, FacadePattern, HouseDoc, Id, Side } from '../../../core/types'
import { patternFaceOf } from '../facadeGeometry'
import type { FaceRect, PatternFace } from '../pattern/drivers'
import type { FaceBend } from '../pattern/faceBend'
import { wallFaceMatrix } from '../pattern/patternDraw'
import { wallBendFrame, wallFaceBend } from '../pattern/wallBend'
import { windowedLayout, type FaceWindow, type WindowDraw, type WindowedLayout } from '../pattern/windowLayout'
import { faceKey, wrapChain, type WrapChain, type WrapFace } from './chain'
import { atsAlong, keptAts, wrapStretches, type WrapStretch } from './stretch'

/** One face's part of a wrap. */
export interface WrapFaceDraw {
  face: WrapFace
  stretch: WrapStretch
  /** wrap metres at the face's own metre 0 */
  at: number
  /** its stretch, wrap metres, up to its own top */
  window: FaceWindow
  /** wrap metres (x), up from the face's bottom (y) and out of it (z) → the level's space; a bent face's group frame */
  frame: Matrix4
  /** a curved face's places, in wrap metres; null on a straight one */
  bend: FaceBend | null
  /** its copies as the wrap's one layout judged them */
  drawn: WindowDraw
}

export interface WrapLayout {
  id: string
  /** the layer every face holds, within its limits */
  layer: Facade & { pattern: FacadePattern }
  /** the wrap's whole face, wrap metres */
  face: PatternFace
  closed: boolean
  faces: WrapFaceDraw[]
  /** the counts over the whole wrap (a copy crossing a joint counted once) */
  counts: Pick<WindowedLayout, 'copies' | 'clipped' | 'stopped' | 'cap'>
}

/** The layer of a face, when it is a pattern in the wrap `id`. */
function wrapped(doc: HouseDoc, face: { wallId: Id; side: Side }, id: string): Facade | undefined {
  const layer = doc.walls[face.wallId]?.facade?.[face.side]
  return layer?.kind === 'pattern' && layer.pattern && layer.wrap?.id === id ? layer : undefined
}

/** Every face whose layer is in the wrap `id`, by wall id then side. */
export function wrapMembers(doc: HouseDoc, id: string): { wallId: Id; side: Side; at: number; back: boolean }[] {
  const members: { wallId: Id; side: Side; at: number; back: boolean }[] = []
  for (const wall of Object.values(doc.walls)) {
    for (const side of ['left', 'right'] as const) {
      const wrap = wrapped(doc, { wallId: wall.id, side }, id)?.wrap
      if (wrap) members.push({ wallId: wall.id, side, at: wrap.at, back: wrap.back })
    }
  }
  return members.sort((p, q) => (p.wallId < q.wallId ? -1 : p.wallId > q.wallId ? 1 : p.side < q.side ? -1 : 1))
}

/** The chain run the other way: each face walked back, a ring still from the same face. */
function reversed(chain: WrapChain): WrapChain {
  const faces = chain.faces.map((face) => ({ ...face, back: !face.back })).reverse()
  if (chain.closed) faces.unshift(faces.pop()!)
  return { faces, closed: chain.closed }
}

/**
 * The run of the wrap `id` that holds the member with the least `at` (a tie: the lowest wall id), walked the way its
 * stored `back` says, and each of its faces' stored `at`. Members it does not reach stay out (re-forming, rule 17,
 * splits them).
 */
export function wrapRun(doc: HouseDoc, id: string): { chain: WrapChain; stored: number[] } | null {
  const members = wrapMembers(doc, id)
  if (!members.length) return null
  const first = members.reduce((best, m) => (m.at < best.at ? m : best))
  const walked = wrapChain(doc, first, (face) => wrapped(doc, face, id) !== undefined)
  const chain = first.back ? reversed(walked) : walked
  return { chain, stored: chain.faces.map((face) => wrapped(doc, face, id)!.wrap!.at) }
}

/** A bend read in wrap metres: the face's own, `at` metres on. */
function shifted(bend: FaceBend, at: number): FaceBend {
  const back = new Matrix4().makeTranslation(-at, 0, 0)
  return {
    place: (x, target) => bend.place(x - at, target).multiply(back),
    cutPlace: (x, x0, x1, target) => bend.cutPlace(x - at, x0 - at, x1 - at, target).multiply(back),
    breaks: (x0, x1) => bend.breaks(x0 - at, x1 - at).map((x) => x + at),
    key: JSON.stringify([bend.key, at]),
  }
}

/** Laid-out wraps kept by value, so a commit elsewhere keeps each face's copies (and its cut pieces) as they were. */
const layouts = new Map<string, WindowedLayout>()
const LAYOUTS_KEPT = 8
function keptLayout(pattern: FacadePattern, face: PatternFace, windows: readonly FaceWindow[], top: number | undefined, cap: number): WindowedLayout {
  const key = JSON.stringify([pattern, face, windows, top ?? null, cap])
  const kept = layouts.get(key)
  if (kept) {
    layouts.delete(key)
    layouts.set(key, kept)
    return kept
  }
  const laid = windowedLayout(pattern, face, windows, top, cap)
  layouts.set(key, laid)
  if (layouts.size > LAYOUTS_KEPT) layouts.delete(layouts.keys().next().value!)
  return laid
}

/**
 * The wrap `id` laid out (SPEC v38 rule 13): its run's faces, each `at` following on from the first's stored one
 * (rule 19), the wrap's face from the earliest stretch start to the latest end, as tall as its tallest face, holding
 * every face's openings in wrap metres (each where its own stretch reaches); `top` (face-local, a cut wall's stub)
 * leaves out copies reaching above it. Null when no face holds the wrap.
 */
export function wrapLayout(doc: HouseDoc, id: string, top?: number): WrapLayout | null {
  const run = wrapRun(doc, id)
  if (!run || !run.chain.faces.length) return null
  const layer = facadeLimits(wrapped(doc, run.chain.faces[0], id)!) as Facade & { pattern: FacadePattern }
  const stretches = wrapStretches(doc, run.chain, layer.gap)
  if (!stretches.length) return null
  // As re-forming (rule 19) keeps them: the stored ones, on a settled doc.
  const ats = keptAts(atsAlong(stretches, 0), run.stored)
  const openings: FaceRect[] = []
  const parts = stretches.map((stretch, k) => {
    const wall = doc.walls[stretch.face.wallId]
    const own = patternFaceOf(doc, wall, stretch.face.side, layer.gap)
    for (const o of own.openings) {
      const [x0, x1] = stretch.face.back ? [stretch.length - o.x1, stretch.length - o.x0] : [o.x0, o.x1]
      if (x1 <= stretch.s0 || x0 >= stretch.s1) continue
      openings.push({ x0: ats[k] + x0, x1: ats[k] + x1, y0: o.y0, y1: o.y1 })
    }
    const height = Math.max(0, wallTop(doc, wall) - bottomOf(wall))
    return { stretch, at: ats[k], height, window: { x0: ats[k] + stretch.s0, x1: ats[k] + stretch.s1, y1: height } }
  })
  const start = Math.min(...parts.map((p) => p.window.x0))
  const end = Math.max(...parts.map((p) => p.window.x1))
  const face: PatternFace = { start, length: Math.max(0, end - start), height: Math.max(...parts.map((p) => p.height)), openings }
  // The copy cap counts as on the faces alone (rule 18): PATTERN_COPIES_MAX each.
  const laid = keptLayout(layer.pattern, face, parts.map((p) => p.window), top, PATTERN_COPIES_MAX * parts.length)
  const faces = parts.map(({ stretch, at, window }, k): WrapFaceDraw => {
    const base = bottomOf(stretch.wall)
    const bent = wallFaceBend(stretch.wall, stretch.side, layer.gap, base, { from: stretch.s0, to: stretch.s1 })
    const frame = bent ? wallBendFrame(stretch.side) : wallFaceMatrix(stretch.wall, stretch.side).multiply(new Matrix4().makeTranslation(-at, 0, 0))
    return { face: stretch.face, stretch, at, window, frame, bend: bent ? shifted(bent, at) : null, drawn: laid.windows[k] }
  })
  return { id, layer, face, closed: run.chain.closed, faces, counts: { copies: laid.copies, clipped: laid.clipped, stopped: laid.stopped, cap: laid.cap } }
}

/** Each doc's wraps laid out once however many faces ask: by wrap id and top. */
const byDoc = new WeakMap<HouseDoc, Map<string, WrapLayout | null>>()

/**
 * A wall face's part of its wrap and the wrap's layout, or null when the face is in no wrap or its wrap's run does not
 * reach it (it is then drawn alone).
 */
export function wrapDrawOf(doc: HouseDoc, wallId: Id, side: Side, top?: number): { layout: WrapLayout; draw: WrapFaceDraw } | null {
  const id = doc.walls[wallId]?.facade?.[side]?.wrap?.id
  if (id === undefined) return null
  let kept = byDoc.get(doc)
  if (!kept) byDoc.set(doc, (kept = new Map()))
  const key = JSON.stringify([id, top ?? null])
  if (!kept.has(key)) kept.set(key, wrapLayout(doc, id, top))
  const layout = kept.get(key)
  const draw = layout?.faces.find((f) => faceKey(f.face) === faceKey({ wallId, side }))
  return layout && draw ? { layout, draw } : null
}

/**
 * v38: whether any joint of the wrap turns toward its faces (an inside corner): a face's stretch then stops short of its
 * own end, and the cells of the two faces meet there.
 */
export const insideCorner = (layout: WrapLayout): boolean =>
  layout.faces.some(({ stretch }) => stretch.s0 > 1e-6 || stretch.s1 < stretch.length - 1e-6)
