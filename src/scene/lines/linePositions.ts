import { Vector2, Vector3 } from 'three'
import type { LineProps } from './Line'

/** The flat x, y, z list a LineGeometry takes, converted as drei's Line converts its points: a 2-tuple lies on the floor. */
export function linePositions(points: LineProps['points']): number[] {
  return points.flatMap((p) => {
    if (p instanceof Vector3) return [p.x, p.y, p.z]
    if (p instanceof Vector2) return [p.x, p.y, 0]
    if (typeof p === 'number') return [p]
    const [x, y, z] = p
    return [x, y, z ?? 0]
  })
}
