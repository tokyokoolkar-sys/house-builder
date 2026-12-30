// v57: what the tools draw of their own over the house (dots, fills, handles and lines), for its shaders to be made before the first of
// each shows (bar/HandsAhead). The graphics card needs a few milliseconds for each, but they come four at a time as a thing is placed.
import { DoubleSide, MeshBasicMaterial } from 'three'
import { HANDLE_RIM } from './handleLook'
import { Line, type LineProps } from './lines/Line'

/** seen through on both sides */
const FILL = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
/**
 * Every way a mark is drawn: over the house or in it, one-sided or two, the ground under it seen through it or not. They stay, as three lets
 * go of a shader with its material.
 */
const LOOKS: readonly MeshBasicMaterial[] = [
  new MeshBasicMaterial(),
  new MeshBasicMaterial({ depthTest: false }),
  new MeshBasicMaterial({ transparent: true, depthWrite: false }),
  FILL,
  new MeshBasicMaterial({ transparent: true, depthTest: false }),
  new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }),
  new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide }),
  new MeshBasicMaterial(HANDLE_RIM),
]
/** in the house, over it, dashed over it, faint, and the ring one turns things by, with its rim */
const LINES: readonly Omit<LineProps, 'points'>[] = [{}, { depthTest: false }, { dashed: true, depthTest: false }, { transparent: true, opacity: 0.35 }, { transparent: true, depthTest: false, depthWrite: false }, HANDLE_RIM]
const POINTS: [number, number, number][] = [[0, 0, 0], [0, 0, 1]]
const FLAT = new Float32Array(9)

export function MarksAhead() {
  return (
    <>
      {LOOKS.map((look, i) => (
        <mesh key={i} material={look}>
          <boxGeometry />
        </mesh>
      ))}
      {/* a fill worked out from points alone, as the room round a piece of furniture */}
      <mesh material={FILL}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[FLAT, 3]} />
        </bufferGeometry>
      </mesh>
      {LINES.map((look, i) => (
        <Line key={i} points={POINTS} {...look} />
      ))}
    </>
  )
}
