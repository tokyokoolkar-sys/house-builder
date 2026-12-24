// v45 (SPEC v45 H3, H4): the five neighbour styles, ported from the preview (house-builder/proto-houses/widget.html).
// Each builds a house centred on the origin inside a W x D envelope (x across the frontage, front at +z): every part,
// overhangs and all, stays inside it. A style lists the roof families and massing variants it can build; the caller
// picks them (rule H5), the seed picks the rest.
import type { StreetStyle } from '../../../core/types'
import { door, faceLength, glazing, mass, Parts, punched, slats, volume, type Paint, type Random } from './parts'
import { roofButterfly, roofFlat, roofGable, roofHip, roofShed } from './roofs'

export type RoofFamily = 'flat' | 'gable' | 'butterfly' | 'shed' | 'hip'
/** every street style but the mix */
export type HouseStyle = Exclude<StreetStyle, 'mixed' | 'dutch' | 'suburb' | 'village'>

type Range = readonly [number, number]

export interface StyleDef {
  label: string
  roofs: readonly RoofFamily[]
  variants: readonly string[]
  /** the envelope's width and depth range for a variant (its least at or over `least`) */
  size: (variant: string) => { w: Range; d: Range }
  /** under this the style builds its compact house (rule H4) */
  least: { w: number; d: number }
  build: (r: Random, W: number, D: number, roof: RoofFamily, variant: string) => Parts
  /** the compact house's wall and roof paints, one pair picked by the seed */
  compact: readonly (readonly [Paint, Paint])[]
}

/** how far anything on a wall face stands proud of it at most (slats 0.35 m): volumes keep this far inside the envelope */
const FACE = 0.4

function modern(r: Random, W: number, D: number, _roof: RoofFamily, variant: string): Parts {
  const P = new Parts()
  const H = 3.1
  const wm = r.pick<Paint>(['render', 'render', 'renderGrey'])
  const am = r.pick<Paint>(['timber', 'dark', 'timber'])
  const [x0, x1, z0, z1] = [-W / 2 + FACE, W / 2 - FACE, -D / 2 + FACE, D / 2 - FACE]
  const w = x1 - x0
  const d = z1 - z0
  if (variant === 'stack') {
    // an upper box slid over the ground floor, cantilevered past its front
    const G = volume(x0, z0, x1, z1 - r.range(1.4, 2.6), 0, H)
    const uw = w * r.range(0.55, 0.8)
    const ux = r.chance(0.5) ? x0 : x1 - uw
    const U = volume(ux, z0 + r.range(0, d * 0.25), ux + uw, z1, H, 2 * H)
    mass(P, G, wm)
    mass(P, U, am)
    roofFlat(P, G, 0, 0.2, 0.25, wm)
    roofFlat(P, U, 0, 0.2, 0.2, am)
    const L = faceLength(G, 'front')
    glazing(P, G, 'front', 0.4, L * r.range(0.5, 0.75), 0.05, H - 0.3, 1.6)
    door(P, G, 'front', L - 1.2, 0)
    glazing(P, U, 'front', 0.5, uw - 0.5, H + 0.8, H + 2.4, 2.2)
    punched(P, G, 'left', 0, { bay: 3.5, w: 0.5, h: 2.2, sill: 0.4 })
    punched(P, U, 'right', H, { bay: 4, w: 1.6, h: 1.2, sill: 0.9, skip: (i) => i % 2 === 1 })
    punched(P, G, 'back', 0, { bay: 3, w: 2, h: 2.4, sill: 0.1 })
  } else if (variant === 'L') {
    // a two-storey wing beside a single-storey one, its roof a terrace behind a glass rail
    const aw = w * r.range(0.42, 0.58)
    const left = r.chance(0.5)
    const ax = left ? x0 : x1 - aw
    const A = volume(ax, z0, ax + aw, z0 + d * r.range(0.8, 1), 0, 2 * H)
    const B = volume(left ? x0 + aw : x0, z0 + d * r.range(0, 0.15), left ? x1 : x1 - aw, z1 - d * r.range(0, 0.25), 0, H)
    mass(P, A, am)
    mass(P, B, wm)
    roofFlat(P, A, 0, 0.2, 0.2, am)
    roofFlat(P, B, 0, 0.2, 0, wm)
    const y = H + 0.2
    P.box(B.x0, y, B.z1 - 0.05, B.x1, y + 1, B.z1, 'glass', 'glass', true)
    if (left) P.box(B.x1 - 0.05, y, B.z0, B.x1, y + 1, B.z1 - 0.05, 'glass', 'glass', true)
    else P.box(B.x0, y, B.z0, B.x0 + 0.05, y + 1, B.z1 - 0.05, 'glass', 'glass', true)
    glazing(P, B, 'front', 0.4, faceLength(B, 'front') - 0.4, 0.05, H - 0.3, 1.5)
    door(P, A, 'front', aw / 2, 0)
    glazing(P, A, 'front', aw / 2 + 0.8, aw - 0.4, 0.05, 2.2, 9)
    glazing(P, A, 'front', 0.4, aw - 0.4, H + 0.9, H + 2.3, 1.8)
    punched(P, A, left ? 'left' : 'right', H, { bay: 3, w: 0.5, h: 2.2, sill: 0.3 })
  } else {
    // loggia: the upper floor over a recessed ground floor, a corner post at the open end
    const G = volume(x0 + 0.6, z0, x1, z1 - r.range(1.6, 2.4), 0, H)
    const U = volume(x0, z0, x1, z1, H, 2 * H)
    mass(P, G, wm)
    mass(P, U, wm)
    P.box(x0, 0, z1 - 0.35, x0 + 0.35, H, z1, wm, 'massing')
    roofFlat(P, U, 0, 0.2, 0.3, wm)
    const slatted = r.chance(0.6)
    if (slatted) slats(P, U, 'front', 0.1, w * r.range(0.35, 0.6), H + 0.2, 2 * H - 0.1, 0.16, 0.06, 0.25, 'timber')
    glazing(P, U, 'front', slatted ? w * 0.62 : 0.6, w - 0.6, H + 0.7, H + 2.4, 1.8)
    const L = faceLength(G, 'front')
    glazing(P, G, 'front', 0.4, L - 1.6, 0.05, H - 0.3, 1.4)
    door(P, G, 'front', L - 0.9, 0, 'dark')
    punched(P, U, 'left', H, { bay: 4, w: 1.4, h: 1.4, sill: 0.9 })
  }
  return P
}

function midCentury(r: Random, W: number, D: number, roof: RoofFamily, variant: string): Parts {
  const P = new Parts()
  const H = r.range(2.7, 3.0)
  const o = r.range(0.9, 1.3)
  const wm = r.pick<Paint>(['white', 'wood', 'white'])
  const accent = r.pick<Paint>(['orange', 'teal', 'mustard'])
  let ax0 = -W / 2 + o
  let ax1 = W / 2 - o
  // a carport beside the house, only where the house keeps 6 m
  // wide enough that its clear span, between the post and the wall, keeps a 3 m driveway (rule A6)
  const carportWidth = r.range(3.3, 3.8)
  const carport = variant === 'carport' && ax1 - ax0 - carportWidth >= 6
  const carportLeft = r.chance(0.5)
  let cx0 = 0
  let cx1 = 0
  if (carport) {
    if (carportLeft) {
      cx0 = ax0
      cx1 = ax0 + carportWidth
      ax0 = cx1
    } else {
      cx1 = ax1
      cx0 = ax1 - carportWidth
      ax1 = cx0
    }
  }
  const z0 = -D / 2 + o
  const z1 = D / 2 - o
  const spare = Math.max(0, z1 - z0 - 5)
  const M = volume(ax0, z0 + r.range(0, Math.min(1, spare * 0.4)), ax1, z1 - r.range(0, Math.min(D * 0.2, spare * 0.6)), 0, H)
  mass(P, M, wm)
  let top: number
  if (roof === 'gable') top = roofGable(P, M, 'x', r.range(8, 14), o, 0.18, 'roofDark', wm)
  else if (roof === 'butterfly') top = roofButterfly(P, M, r.range(7, 12), o, 0.16, 'roofDark', wm)
  else top = roofFlat(P, M, o, 0.3, 0, 'white')
  const L = faceLength(M, 'front')
  const gl0 = L * r.range(0.05, 0.3)
  const gl1 = gl0 + L * r.range(0.35, 0.5)
  glazing(P, M, 'front', gl0, gl1, 0.02, H - 0.08, 1.2)
  door(P, M, 'front', Math.min(L - 0.8, gl1 + 1), 0, accent)
  // a clerestory strip beside the door, or along the side under a butterfly
  if (roof !== 'butterfly') glazing(P, M, 'front', gl1 + 1.7, L - 0.3, H - 0.6, H - 0.12, 1.4)
  else glazing(P, M, 'left', 0.3, faceLength(M, 'left') - 0.3, H - 0.7, H - 0.1, 1.2)
  punched(P, M, 'back', 0, { bay: 2.6, w: 2, h: 2.6, sill: 0.05 })
  punched(P, M, 'right', 0, { bay: 4, w: 0.9, h: 0.6, sill: 1.8 })
  if (r.chance(0.5)) {
    // a breeze-block screen before the front
    const sw = Math.min(r.range(2.4, 3.4), L - 0.4)
    if (sw >= 1.2) {
      const [sx, sz] = [M.x0 + 0.2, M.z1 + 0.55]
      P.box(sx, 0, sz, sx + sw, 2.1, sz + 0.2, 'screen', 'detail')
      for (let i = 0; i < Math.floor(sw / 0.4); i++) {
        for (let j = 0; j < 5; j++) P.box(sx + 0.1 + i * 0.4, 0.25 + j * 0.38, sz - 0.01, sx + 0.3 + i * 0.4, 0.45 + j * 0.38, sz + 0.21, 'screenHole', 'detail')
      }
    }
  }
  if (r.chance(0.5)) {
    // a stone chimney through the back of the roof
    const cx = r.range(M.x0 + 0.6, Math.max(M.x0 + 0.6, M.x1 - 1.6))
    P.box(cx, 0, M.z0 - 0.2, cx + 1, top + 0.9, M.z0 + 0.8, 'stone', 'detail')
  }
  if (carport) {
    const cz0 = Math.max(M.z1 - 5.6, -D / 2 + 0.6)
    const cz1 = M.z1
    const post = carportLeft ? cx0 + 0.1 : cx1 - 0.2
    for (const z of [cz0, cz1 - 0.1]) P.box(post, 0, z, post + 0.1, H - 0.1, z + 0.1, 'white', 'detail')
    P.box(cx0 - (carportLeft ? o * 0.5 : 0), H - 0.1, cz0 - 0.3, cx1 + (carportLeft ? 0 : o * 0.5), H + 0.1, cz1 + o * 0.6, 'white', 'detail')
    // the clear span between the posts and the house (kept 0.1 m off its wall and windows), where a driveway runs in
    P.carport = { x0: carportLeft ? post + 0.1 : cx0 + 0.1, x1: carportLeft ? cx1 - 0.1 : post, back: cz0 }
  }
  return P
}

function nordic(r: Random, W: number, D: number, _roof: RoofFamily, variant: string): Parts {
  const P = new Parts()
  const [wm, rm] = r.pick<readonly [Paint, Paint]>([
    ['black', 'black'],
    ['falu', 'roofDark'],
    ['white', 'roofDark'],
    ['greywood', 'greywood'],
    ['black', 'roofDark'],
  ])
  const pitch = r.range(38, 48)
  const eave = r.range(2.9, 4.3)
  const bw = Math.min(W - 0.6, r.range(6, 8.2))
  const bl = Math.min(D - 0.6, r.range(9.5, 14))
  const side = r.chance(0.5) ? -1 : 1
  const bx = variant === 'one' ? r.range(-W / 2 + 0.3, W / 2 - 0.3 - bw) : side < 0 ? -W / 2 + 0.3 : W / 2 - 0.3 - bw
  // the barn, its gable end to the street
  const B = volume(bx, D / 2 - 0.3 - bl, bx + bw, D / 2 - 0.3, 0, eave)
  mass(P, B, wm)
  const top = roofGable(P, B, 'z', pitch, 0.1, 0.15, rm, wm)
  // the glazed gable
  const t = Math.tan((pitch * Math.PI) / 180)
  const u0 = bw * r.range(0.18, 0.3)
  const u1 = bw - u0
  const up = (u: number) => eave + Math.min(u, bw - u) * t - 0.45
  const [xa, xb, xc, z] = [B.x0 + u0, B.x0 + u1, (B.x0 + B.x1) / 2, B.z1 + 0.03]
  P.box(xa, 0.05, B.z1, xb, eave - 0.05, z, 'glass', 'glass')
  P.poly('glass', [[xa, eave - 0.05, z], [xb, eave - 0.05, z], [xb, up(u1), z], [xc, up(bw / 2), z], [xa, up(u0), z]], 'glass')
  for (const x of [xa, xb, xc]) P.box(x - 0.04, 0.05, B.z1, x + 0.04, up(x - B.x0), z + 0.03, 'frame', 'detail')
  P.box(xa, eave - 0.1, B.z1, xb, eave, z + 0.03, 'frame', 'detail')
  const long = side < 0 ? 'right' : 'left'
  punched(P, B, long, 0, { bay: r.range(2.4, 3.2), w: 0.8, h: r.range(1.6, 2.2), sill: 0.4, skip: (i, n) => i === n - 1 })
  door(P, B, long, bl - 0.9, 0, 'dark')
  punched(P, B, 'back', eave - 0.2, { bay: bw, w: 1, h: 1, sill: 0.2 })
  if (variant !== 'one') {
    // a smaller barn beside it (two), or a flat-roofed annex (link), joined by a low link
    const ow = Math.min(r.range(4.5, 6), W - bw - 0.9)
    const ol = Math.min(r.range(6, 9), D - 1)
    const oz1 = D / 2 - 0.3 - r.range(1.5, 3.5)
    const oz0 = Math.max(-D / 2 + 0.3, Math.min(oz1 - 3, D / 2 - 0.3 - ol - r.range(0.5, 2.5)))
    const two = variant === 'two'
    const oh = two ? eave * r.range(0.75, 0.95) : 2.9
    if (ow > 3.4 && oz1 - oz0 >= 3) {
      const ox = side < 0 ? B.x1 + 0.2 : B.x0 - 0.2 - ow
      const O = volume(ox, oz0, ox + ow, oz1, 0, oh)
      mass(P, O, two ? wm : 'dark')
      if (two) roofGable(P, O, 'z', pitch, 0.1, 0.15, rm, wm)
      else roofFlat(P, O, 0, 0.15, 0, 'dark')
      glazing(P, O, 'front', 0.4, ow - 0.4, 0.05, Math.min(2.5, oh - 0.3), 1.5)
      if (side < 0) P.box(B.x1, 0, O.z0 + 0.5, O.x0, 2.6, O.z1 - 0.5, 'dark', 'massing')
      else P.box(O.x1, 0, O.z0 + 0.5, B.x0, 2.6, O.z1 - 0.5, 'dark', 'massing')
    }
  }
  if (r.chance(0.4)) P.box(xc + 0.6, top - 1.4, B.z0 + 1, xc + 1.1, top + 0.5, B.z0 + 1.5, 'dark', 'detail')
  return P
}

function tropical(r: Random, W: number, D: number, roof: RoofFamily, variant: string): Parts {
  const P = new Parts()
  const H = 3.2
  // the deep overhang, held so the ground floor keeps 5 m each way
  const o = Math.min(r.range(1.2, 1.7), (W - 5) / 2, (D - 5) / 2)
  const wm = r.pick<Paint>(['cream', 'white', 'cream'])
  const [X0, X1, Z0, Z1] = [-W / 2 + o, W / 2 - o, -D / 2 + o, D / 2 - o]
  const G = volume(X0, Z0, X1, Z1, 0, H)
  mass(P, G, wm)
  const L = faceLength(G, 'front')
  glazing(P, G, 'front', L * 0.1, L * r.range(0.6, 0.8), 0.02, H - 0.35, 1.4)
  door(P, G, 'front', L * 0.9, 0, 'timber')
  if (r.chance(0.6)) P.box(G.x0 + 0.1, 0, G.z1, G.x0 + 0.1 + Math.min(1.6, L * 0.1), 0.9, G.z1 + 0.25, 'stone', 'detail')
  punched(P, G, 'left', 0, { bay: 2.8, w: 1.4, h: 1.6, sill: 0.9 })
  if (variant === 'full') {
    // two full storeys under a hip or a deep slab
    const U = volume(G.x0, G.z0, G.x1, G.z1, H, 2 * H)
    mass(P, U, wm)
    if (roof === 'hip') roofHip(P, U, r.range(26, 34), o, 0.2, r.pick<Paint>(['tile', 'roofDark']))
    else roofFlat(P, U, o, 0.25, 0, 'white')
    const LU = faceLength(U, 'front')
    glazing(P, U, 'front', 0.6, LU * 0.45, H + 0.4, 2 * H - 0.3, 1.3)
    slats(P, U, 'front', LU * 0.5, LU - 0.4, H + 0.2, 2 * H - 0.05, 0.18, 0.06, 0.2, 'timber')
    punched(P, U, 'right', H, { bay: 2.6, w: 1.2, h: 1.5, sill: 0.9 })
    return P
  }
  // twotier: an upper floor set in over the ground floor's wide slab, at least 3.5 m each way
  const inset = Math.max(0.3, Math.min(r.range(0.6, 1.6), (X1 - X0 - 4.5) / 2, (Z1 - Z0 - 3.5) / 1.6))
  const U = volume(X0 + inset + r.range(0, 1), Z0 + inset * 0.6, X1 - inset, Z1 - inset, H, 2 * H)
  mass(P, U, wm)
  const over = Math.min(o, inset * 0.6 + o - 0.3)
  const LU = faceLength(U, 'front')
  if (roof === 'hip') {
    P.box(X0 - o, H, Z0 - o, X1 + o, H + 0.18, Z1 + o, 'white', 'massing')
    roofHip(P, U, r.range(24, 32), over, 0.2, 'tile')
    glazing(P, U, 'front', 0.5, LU * 0.55, H + 0.4, 2 * H - 0.4, 1.3)
    slats(P, U, 'front', LU * 0.6, LU - 0.3, H + 0.25, 2 * H - 0.05, 0.18, 0.06, 0.22, 'timber')
    punched(P, U, 'right', H, { bay: 2.6, w: 1.2, h: 1.5, sill: 0.9 })
  } else {
    roofFlat(P, G, o, 0.2, 0, 'white')
    roofFlat(P, U, over * 0.9, 0.25, 0, 'white')
    slats(P, U, 'front', 0.2, LU - 0.2, H + 0.25, 2 * H, 0.17, 0.06, 0.35, 'timber')
    glazing(P, U, 'front', 0.2, LU - 0.2, H + 0.3, 2 * H - 0.3, 2)
  }
  return P
}

function japanese(r: Random, W: number, D: number, roof: RoofFamily, variant: string): Parts {
  const P = new Parts()
  const H = 2.9
  const [wm, rm] = r.pick<readonly [Paint, Paint]>([
    ['white', 'charcoal'],
    ['charcoal', 'charcoal'],
    ['black', 'black'],
    ['white', 'roofDark'],
  ])
  const I = 0.5
  const [X0, X1, Z0, Z1] = [-W / 2 + I, W / 2 - I, -D / 2 + I, D / 2 - I]
  const highBack = r.chance(0.5)
  const volumes = []
  if (variant === 'two') {
    // two volumes side by side: a two-storey one and a lower one set back
    const sx = X0 + (X1 - X0) * r.range(0.45, 0.6)
    volumes.push(volume(X0, Z0 + r.range(0, 1.5), sx, Z1, 0, 2 * H), volume(sx, Z0, X1, Z1 - r.range(0.8, 2.5), 0, H))
  } else {
    volumes.push(volume(X0 + r.range(0, 1), Z0, X1 - r.range(0, 1), Z1 - r.range(0, 1), 0, r.pick([1, 2, 2]) * H))
  }
  volumes.forEach((v, i) => {
    mass(P, v, i > 0 ? r.pick<Paint>([wm, 'lightwood']) : wm)
    if (roof === 'shed') roofShed(P, v, highBack, r.range(8, 16), 0.35, 0.12, rm, wm)
    else if (roof === 'flat') roofFlat(P, v, 0.1, 0.12, 0, rm)
    else roofGable(P, v, 'x', r.range(18, 26), 0.25, 0.1, rm, wm)
  })
  const A = volumes[0]
  const L = faceLength(A, 'front')
  if (A.y1 > H) {
    const w = Math.min(r.range(1.6, 3.2), L - 1)
    const u = r.range(0.4, Math.max(0.4, L - w - 0.4))
    glazing(P, A, 'front', u, u + w, H + 0.7, H + 0.7 + r.range(1, 1.8), 9)
  }
  // a slatted screen beside the door
  const sw = Math.min(L - 1.9, r.range(1.8, 3.2))
  if (sw > 0.5) slats(P, A, 'front', 0.3, 0.3 + sw, 0, H - 0.4, 0.12, 0.05, 0.18, 'lightwood')
  door(P, A, 'front', Math.min(L - 0.8, 0.3 + Math.max(0, sw) + 1), 0, 'lightwood')
  punched(P, A, 'left', 0, { bay: 4, w: 0.4, h: 2, sill: 0.4 })
  if (volumes[1]) glazing(P, volumes[1], 'front', 0.4, faceLength(volumes[1], 'front') * r.range(0.4, 0.8), 0.05, H - 0.5, 2.4)
  punched(P, A, 'back', 0, { bay: 3, w: 2.2, h: 2.2, sill: 0.1 })
  return P
}

export const HOUSE_STYLES: Record<HouseStyle, StyleDef> = {
  modern: {
    label: 'Modern',
    roofs: ['flat'],
    variants: ['stack', 'L', 'loggia'],
    size: () => ({ w: [8, 13], d: [8, 12.5] }),
    least: { w: 7, d: 7 },
    build: modern,
    compact: [
      ['render', 'render'],
      ['renderGrey', 'dark'],
    ],
  },
  midCentury: {
    label: 'Mid-century',
    roofs: ['gable', 'butterfly', 'flat'],
    variants: ['plain', 'carport'],
    size: (variant) => ({ w: variant === 'carport' ? [13.5, 17] : [10, 15.5], d: [8.5, 12] }),
    least: { w: 8, d: 7.5 },
    build: midCentury,
    compact: [
      ['white', 'roofDark'],
      ['wood', 'roofDark'],
    ],
  },
  nordic: {
    label: 'Nordic barn',
    roofs: ['gable'],
    variants: ['one', 'two', 'link'],
    size: (variant) => ({ w: variant === 'one' ? [6.6, 9] : [11.5, 15], d: [10.5, 15] }),
    least: { w: 6.6, d: 10 },
    build: nordic,
    compact: [
      ['black', 'black'],
      ['falu', 'roofDark'],
      ['greywood', 'greywood'],
    ],
  },
  tropical: {
    label: 'Tropical modern',
    roofs: ['hip', 'flat'],
    variants: ['twotier', 'full'],
    size: () => ({ w: [9.5, 14.5], d: [9, 13] }),
    least: { w: 8, d: 8 },
    build: tropical,
    compact: [
      ['cream', 'tile'],
      ['white', 'roofDark'],
    ],
  },
  japanese: {
    label: 'Japanese minimal',
    roofs: ['shed', 'flat', 'gable'],
    variants: ['one', 'two'],
    size: () => ({ w: [7, 11], d: [7.5, 11] }),
    least: { w: 6, d: 6 },
    build: japanese,
    compact: [
      ['white', 'charcoal'],
      ['charcoal', 'charcoal'],
    ],
  },
}

/**
 * The compact house (rule H4): one storey filling the envelope less its margins, the style's paints and the roof asked
 * for, a door and a window on its front.
 */
export function compactHouse(r: Random, W: number, D: number, style: HouseStyle, roof: RoofFamily): Parts {
  const P = new Parts()
  const [wall, cover] = r.pick(HOUSE_STYLES[style].compact)
  const m = 0.9
  const v = volume(-W / 2 + m, -D / 2 + m, W / 2 - m, D / 2 - m, 0, 2.9)
  mass(P, v, wall)
  if (roof === 'flat') roofFlat(P, v, 0, 0.2, 0.2, wall)
  else if (roof === 'gable') roofGable(P, v, style === 'nordic' ? 'z' : 'x', style === 'nordic' ? 40 : style === 'midCentury' ? 12 : 25, 0.3, 0.15, cover, wall)
  else if (roof === 'shed') roofShed(P, v, r.chance(0.5), 12, 0.3, 0.12, cover, wall)
  else if (roof === 'hip') roofHip(P, v, 28, 0.4, 0.2, cover)
  else roofButterfly(P, v, 9, 0.4, 0.16, cover, wall)
  const L = faceLength(v, 'front')
  door(P, v, 'front', L * 0.3, 0)
  glazing(P, v, 'front', L * 0.3 + 0.9, L - 0.4, 0.9, 2.3, 1.2)
  return P
}

