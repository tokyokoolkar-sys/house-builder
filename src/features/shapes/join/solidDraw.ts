// How a solid is drawn (SPEC v10): hard edges kept where faces meet at a corner, a texture laid in metres.
import { BufferAttribute, BufferGeometry } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { metricUVs } from '../../finishes/uv'
import { UNROLLED } from '../geometry'

/** faces meeting at more than this show a hard edge; a round shape's facets shade smooth */
const CREASE_ANGLE = Math.PI / 6

/** The local solid as drawn: hard edges kept, a texture laid in metres. */
export function displayGeometry(solid: BufferGeometry): BufferGeometry {
  const drawn = toCreasedNormals(solid, CREASE_ANGLE)
  drawn.setAttribute('uv', new BufferAttribute(new Float32Array(drawn.getAttribute('position').count * 2), 2))
  return drawn.hasAttribute(UNROLLED) ? unrolledUVs(drawn) : metricUVs(drawn)
}

/** v50: a bent solid's texture laid on it as it was before it was bent, so it runs round the curve in one piece. */
export function unrolledUVs(drawn: BufferGeometry): BufferGeometry {
  const flat = new BufferGeometry()
  flat.setAttribute('position', drawn.getAttribute(UNROLLED))
  flat.setAttribute('uv', new BufferAttribute(new Float32Array(drawn.getAttribute('position').count * 2), 2))
  flat.computeVertexNormals()
  drawn.setAttribute('uv', metricUVs(flat).getAttribute('uv'))
  drawn.deleteAttribute(UNROLLED)
  return drawn
}
