// v35 traced glass: the layouts of the records the traced glass reads (design section 1), shared by the writer (P1,
// records.ts) and the reader (P3, traceNodes.ts). Offsets are in 32-bit words from the start of a record; u32 fields
// sit in the f32 buffer bitcast. Change a layout here only, and both sides follow.

/** words in one vec4 */
export const VEC4 = 4

/**
 * Hit record, one per BVH object (its `objectIndex`), HIT_VEC4S vec4 f32:
 * h0 albedo rgb (linear: material colour x instance colour), flags (u32: HIT_FLAGS);
 * h1 albedo layer, normal layer (i32 bitcast, -1 none), normalScale xy;
 * h2 uv repeat xy, uv offset xy (the colour map's transform, used for the normal map too);
 * h3 roughness, metalness, shading offset (u32: where the geometry's vertex 0 sits in the shading buffer, in vertices),
 *    mean-albedo fallback (1: the map could not be read and the albedo holds its mean);
 * h4 emissive rgb (colour x intensity, linear), 0.
 */
export const HIT_VEC4S = 5
export const HIT_WORDS = HIT_VEC4S * VEC4
export const HIT = {
  albedo: 0,
  flags: 3,
  albedoLayer: 4,
  normalLayer: 5,
  normalScale: 6,
  repeat: 8,
  offset: 10,
  roughness: 12,
  metalness: 13,
  shadingOffset: 14,
  meanFallback: 15,
  emissive: 16,
} as const

/** h0.w's bits: which faces are front (0 the winding's, 1 both, 2 mirrored, as DDGI's writeSurface), vertex colours, the glass proxy */
export const HIT_FLAGS = {
  sidesMask: 0b11,
  vertexColours: 1 << 2,
  proxy: 1 << 3,
} as const

/**
 * Pane record, one per pane of the glass proxy (its pane index), PANE_VEC4S vec4 f32, from vec4 `paneBase` of the
 * `glassData` buffer (hit records first, then pane records: one buffer for the binding budget):
 * p0 tint rgb (linear, GLASS_TINT_COLOR), kind (PaneKind: 1 traced, 2 pass-through);
 * p1 opacity (one pane's, GLASS_TINT_OPACITY), glass (m), depth (m), unit id (u32);
 * p2 z (m), the pane's half depth (m), roughness, 0;
 * p3 the pane's centre (world, m): the centre of its geometry's bounds, never its mesh's origin (an outline pane's
 *    mesh stands at the opening's centre, bentGeometry's partPosition), 0.
 * Unit ids count from 1 (0 is no unit), one per unit and one per instance of an instanced pane mesh (railing panels);
 * an instanced mesh's panes are consecutive, in instance order, from its first (GlassHost.paneIndex).
 */
export const PANE_VEC4S = 4
export const PANE_WORDS = PANE_VEC4S * VEC4
export const PANE = {
  tint: 0,
  kind: 3,
  opacity: 4,
  glass: 5,
  depth: 6,
  unitId: 7,
  z: 8,
  half: 9,
  roughness: 10,
  centre: 12,
} as const

/** The vec4 where the pane records start, after room for `hitCapacity` hit records. */
export const paneBaseOf = (hitCapacity: number): number => hitCapacity * HIT_VEC4S

/**
 * Shading buffer, one entry per packed vertex, SHADING_WORDS u32: uv.x f32, uv.y f32, the smooth normal (oct16, as
 * three-mesh-bvh packs it), the vertex colour (rgba8 unorm, white when none). For the glass proxy's vertices the last
 * word is the pane index instead of a colour. A hit record's shading offset is where its geometry's vertex 0 sits; a
 * hit's vertex indices (relative to its geometry) count from there.
 */
export const SHADING_WORDS = 4
export const SHADING = { uvX: 0, uvY: 1, normal: 2, colour: 3, paneIndex: 3 } as const

/** The object record's `visible` word (three-mesh-bvh 0.10.1's objectRecordStruct, u32 offset 32). */
export const OBJECT_VISIBLE_WORD = 32
