// v47 (SPEC v47 rules 6-10), WebGPU: hex tiling in TSL, the twin of hexGL.ts (WebGL) written from the same equations
// with the same hash, so both renderers put the same tiles in the same places (rule 10). Loaded only with three's
// WebGPU build (catalogNodes.ts, from webgpuRenderer.ts): nodeSlots.ts hands its nodes to the rest of the app.
//
// After Mikkelsen 2022, "Practical Real-Time Hex-Tiling", JCGT 11(2), Listings 1-4, 8, 9 (RESEARCH-TEXTURE-TILING.md).
// The texture plane is cut into a triangle lattice; each lattice point is the centre of a hexagonal tile that reads the
// texture at a random offset (and turn). A fragment blends its three nearest tiles with barycentric weights raised to 7
// and weighted by each sample's metric (luminance for colour and roughness, slope for normals). Every sample takes
// explicit gradients (the continuous uv's, turned with its tile), or the tile borders would drop to the smallest mip.
//
// Phase E (SPEC v47 rule 15): every drawn texture, hex-tiled or not, is brightened and darkened by up to 7% over a few
// metres of its surface, hexGL.ts's hexVariation on the same hash.
/* eslint-disable @typescript-eslint/no-explicit-any -- three's TSL typings lose node kinds in arithmetic (as lensGPU.ts casts) */
import type { Texture } from 'three'
import { context, cos, dFdx, dFdy, dot, float, floor, Fn, fract, materialColor, materialReference, max, mix, normalize, pow, sin, sqrt, step, TBNViewMatrix, texture, uv, vec2, vec3, vec4 } from 'three/tsl'
import { HEX_TURN, SURFACE_UNIT } from './hexGL'

type N = any

const SQRT3_2 = 2 * Math.sqrt(3)
/** Mikkelsen §3: the weights' exponent and the metric's fall-off contrast */
const GAMMA = 7
const BETA = 0.6

/** three's mxHextileHash (MaterialXHextile.js): arithmetic only, so every GPU gives the same tiles */
function hash2(p: N): N {
  const p3f = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)))
  const p3 = p3f.add(dot(p3f, p3f.yzx.add(33.33)))
  return fract(vec2(p3.x, p3.x).add(vec2(p3.y, p3.z)).mul(vec2(p3.z, p3.y)))
}

/** value noise in -1..1: a hash at each whole point, blended smoothly between them (hexGL.ts's hexValue) */
function valueNoise(p: N): N {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(vec2(3).sub(f.mul(2)))
  const a = hash2(i).x
  const b = hash2(i.add(vec2(1, 0))).x
  const c = hash2(i.add(vec2(0, 1))).x
  const d = hash2(i.add(vec2(1, 1))).x
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y).mul(2).sub(1)
}

/** The slow variation at `metres` on the surface: 1 ± up to 0.07, two octaves (4 m and 1.6 m) centred on zero. */
function variation(metres: N): N {
  const n = valueNoise(metres.div(4)).mul(0.65).add(valueNoise(metres.div(1.6).add(vec2(31.7, 11.3))).mul(0.35))
  return n.mul(0.07).add(1)
}

/** a catalog surface's own metres: its UVs times the metres one UV unit covers (its userData) */
const catalogMetres = () => uv().mul(materialReference(`userData.${SURFACE_UNIT}`, 'float') as N)

interface Tile {
  /** where this tile reads the texture */
  st: N
  /** the continuous UV's screen gradients, turned with the tile */
  dx: N
  dy: N
  cs: N
  sn: N
}

interface Lattice {
  tiles: [Tile, Tile, Tile]
  /** the three barycentric weights */
  w: N
}

/** this material's turn: 1 turns each tile anywhere in ±180°, 0 shifts only (SPEC v47 rule 7) */
const turnOf = () => materialReference(`userData.${HEX_TURN}`, 'float') as N

/** The three tiles around `st` (in texture copies), Listings 1 and 3. */
function hexLattice(st: N): Lattice {
  const dSTdx = dFdx(st)
  const dSTdy = dFdy(st)
  const s = st.mul(SQRT3_2)
  // skewed onto the triangle grid of regular hexagons; `centre` below undoes it
  const skewed = vec2(s.x.sub(s.y.mul(0.57735027)), s.y.mul(1.15470054))
  const base = floor(skewed)
  const f = fract(skewed)
  const z = float(1).sub(f.x).sub(f.y)
  const sg = step(0, z.negate())
  const s2 = sg.mul(2).sub(1)
  const w = vec3(z.negate().mul(s2), sg.sub(f.y.mul(s2)), sg.sub(f.x.mul(s2)))
  const vertices = [base.add(vec2(sg, sg)), base.add(vec2(sg, float(1).sub(sg))), base.add(vec2(float(1).sub(sg), sg))]
  const turn = turnOf()
  const tiles = vertices.map((vertex) => {
    const centre = vec2(vertex.x.add(vertex.y.mul(0.5)), vertex.y.mul(0.8660254)).div(SQRT3_2)
    const angle = hash2(vertex.add(vec2(19.19, 7.31))).x.mul(2).sub(1).mul(turn.mul(Math.PI))
    const cs = cos(angle)
    const sn = sin(angle)
    // q turned by -angle, so the texture shows turned by +angle (hexGL.ts's hexTurned)
    const turned = (q: N) => vec2(q.x.mul(cs).add(q.y.mul(sn)), q.y.mul(cs).sub(q.x.mul(sn)))
    return { st: turned(st.sub(centre)).add(centre).add(hash2(vertex)), dx: turned(dSTdx), dy: turned(dSTdy), cs, sn }
  })
  return { tiles: tiles as [Tile, Tile, Tile], w }
}

/** Listing 8: an S-curve on the weights; k = log(1 - r) / log(0.5), r 0.75 gives 2. */
function gain3(x: N, k: number): N {
  const s = step(vec3(0.5), x).mul(2)
  const m = vec3(2).sub(s.mul(2))
  const res = s.mul(0.5).add(m.mul(0.25).mul(pow(max(s.add(x.mul(m)), vec3(0)), vec3(k))))
  return res.div(res.x.add(res.y).add(res.z))
}

/** §2 Eq. 1: the barycentric weights sharpened, scaled by each sample's metric, renormalised. */
function weights(w: N, metric: [N, N, N]): N {
  const dw = mix(vec3(1), vec3(metric[0], metric[1], metric[2]), BETA)
  const raw = dw.mul(pow(max(w, vec3(0)), vec3(GAMMA)))
  return raw.div(raw.x.add(raw.y).add(raw.z))
}

type Sample = (tile: Tile) => N

const blend = (v: N[], W: N) => v[0].mul(W.x).add(v[1].mul(W.y)).add(v[2].mul(W.z))
const luminance = (c: N) => dot(c.xyz, vec3(0.299, 0.587, 0.114))

/** A colour map hex-tiled (Eq. 4's luminance metric; contrast 0.75 as Fig. 7's albedo), alpha 1. */
function hexColour(sample: Sample, lattice: Lattice): N {
  const c = lattice.tiles.map(sample)
  return vec4(blend(c, gain3(weights(lattice.w, [luminance(c[0]), luminance(c[1]), luminance(c[2])]), 2)).rgb, 1)
}

/** A roughness map hex-tiled (its green), the value as its own metric. */
function hexRoughness(sample: Sample, lattice: Lattice): N {
  const c = lattice.tiles.map((tile) => sample(tile).g)
  return blend(c, gain3(weights(lattice.w, [c[0], c[1], c[2]]), 2))
}

/**
 * A tangent-space normal map hex-tiled as height derivatives (Listings 3, 9): each sample becomes -n.xy / n.z, is
 * turned back by its tile's turn, and the derivatives are blended (blending them is blending heights). Eq. 3's metric
 * is the sine of the slope; no S-curve (r 0.5). Returns the tangent-space normal, in the texture's axes.
 */
function hexNormal(sample: Sample, lattice: Lattice): N {
  const d = lattice.tiles.map((tile) => {
    const n = sample(tile).xyz.mul(2).sub(1)
    const d0 = n.xy.negate().div(max(n.z, 1 / 128))
    return vec2(tile.cs.mul(d0.x).sub(tile.sn.mul(d0.y)), tile.sn.mul(d0.x).add(tile.cs.mul(d0.y)))
  })
  const slope = (q: N) => {
    const D = dot(q, q)
    return sqrt(D.div(D.add(1)))
  }
  const deriv = blend(d, weights(lattice.w, [slope(d[0]), slope(d[1]), slope(d[2])]))
  return normalize(vec3(deriv.negate(), 1))
}

/**
 * A colour node the shadow pass can read: three builds a shadow's alpha from `material.colorNode.a` on its own shadow
 * material (Renderer._getShadowNodes, r187), where the references to the material's maps and colour do not exist (the
 * v47 spike: the canvas went blank, with no validation error). There it is plain white; these surfaces are opaque.
 */
const unlessShadow = (colour: N): N => Fn((builder: N) => (builder.material?.isShadowPassMaterial ? vec4(1) : colour))()

/** the material's colour times a hex-tiled colour (three's colour times map, which a colour node replaces), varied */
const tinted = (colour: N, metres: N) => unlessShadow(vec4((materialReference('color', 'color') as N).mul(colour.rgb).mul(variation(metres)), 1))

/** three's own colour (its colour times its map, read where the material's context says), varied: hex tiling off */
const varied = (metres: N) => unlessShadow(vec4((materialColor as N).rgb.mul(variation(metres)), 1))

export interface HexNodes {
  colorNode: N
  normalNode: N
}

/** The colour node of a catalog material drawn with hex tiling off: one for all, as catalogHexNodes. */
export const catalogVariedColour = (): N => varied(catalogMetres())

/** The colour node of a street material drawn with hex tiling off (its uvs are in metres): one for all. */
export const streetVariedColour = (): N => varied(uv())

/**
 * The catalog graph hex-tiled, at catalogNodes.ts's turned, scaled UVs: one for every catalog material, each reading
 * its own maps and turn (nothing that differs between them may be in the graph, nodeSlots.ts). Each sample goes
 * through a context, so the material's own texture is read at a tile's coordinates and gradients. The normal is turned
 * back by the texture's quarter turn into the mesh's tangent frame, as catalogNodes.ts's plain one.
 */
export function catalogHexNodes(turned: N, cosTurn: N, sinTurn: N): HexNodes & { roughnessNode: N } {
  const lattice = hexLattice(turned)
  const reference = (name: string) => (t: Tile) => context(materialReference(name, 'texture') as N, { getUV: () => t.st, getTextureGradient: () => [t.dx, t.dy] })
  const n = hexNormal(reference('normalMap'), lattice)
  const backTurned = vec2(cosTurn.mul(n.x).sub(sinTurn.mul(n.y)), sinTurn.mul(n.x).add(cosTurn.mul(n.y)))
  return {
    colorNode: tinted(hexColour(reference('map'), lattice), catalogMetres()),
    roughnessNode: (materialReference('roughness', 'float') as N).mul(hexRoughness(reference('roughnessMap'), lattice)),
    normalNode: (TBNViewMatrix as N).mul(vec3(backTurned, n.z)).normalize(),
  }
}

/** The street's photo maps hex-tiled, for a material whose uvs are in metres and whose maps cover `tile` metres. */
export function streetHexNodes(map: Texture, normalMap: Texture, tile: number): HexNodes {
  const lattice = hexLattice(uv().div(tile))
  return {
    colorNode: tinted(hexColour((t) => texture(map, t.st).grad(t.dx, t.dy), lattice), uv()),
    normalNode: (TBNViewMatrix as N).mul(hexNormal((t) => texture(normalMap, t.st).grad(t.dx, t.dy), lattice)).normalize(),
  }
}
