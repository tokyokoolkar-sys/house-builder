// How a solid is drawn (SPEC v10): hard edges kept where faces meet at a corner, a texture laid in metres.
import { BufferAttribute, type BufferGeometry } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { metricUVs } from '../../finishes/uv'

/** faces meeting at more than this show a hard edge; a round shape's facets shade smooth */
const CREASE_ANGLE = Math.PI / 6

/** The local solid as drawn: hard edges kept, a texture laid in metres. */
export function displayGeometry(solid: BufferGeometry): BufferGeometry {
  const drawn = toCreasedNormals(solid, CREASE_ANGLE)
  drawn.setAttribute('uv', new BufferAttribute(new Float32Array(drawn.getAttribute('position').count * 2), 2))
  return metricUVs(drawn)
}
