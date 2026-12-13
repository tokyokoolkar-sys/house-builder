// What the knife draws (SPEC v10 Q15, Q16): the outline on its wall face in white as it is clicked, the point under
// the pointer in pop, all of it red where a click would be refused; once closed, the push arrow at its centre and,
// while that is held, the prism it would make. The pointer reaches the knife through ShapeTool.
import { Line } from '../../../scene/lines/Line'
import { useEffect, useMemo } from 'react'
import { DoubleSide, Quaternion, Shape, ShapeGeometry, Vector2, Vector3 } from 'three'
import { COLOR_INVALID, COLOR_POP, HANDLE_COLOR } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { Vec2 } from '../../../core/types'
import { PushArrow } from '../PushArrow'
import { setCutPreview } from '../cut/cutStore'
import { pushed } from '../push'
import { ShapeGhost } from '../ShapeGhost'
import { faceOf, faceWorld, type Face } from './face'
import { knifePush, knifeStep, useKnife } from './knifeStore'
import { knifePrism, outlineCentre } from './outline'

/** the outline floats this far out of its face, so the wall never hides it */
const LIFT = 0.01
const POINT_RADIUS = 0.07
const CURSOR_RADIUS = 0.05
const FILL_OPACITY = 0.25
const noRaycast = () => null
const FRONT = new Vector3(0, 0, 1)

/** A flat dot lying on the face, drawn over the wall. */
function Dot({ face, at, radius, color }: { face: Face; at: Vec2; radius: number; color: string }) {
  const turn = useMemo(() => new Quaternion().setFromUnitVectors(FRONT, new Vector3(face.out.x, 0, face.out.z)), [face.out.x, face.out.z])
  return (
    <mesh name="knife-point" position={faceWorld(face, at, LIFT * 2)} quaternion={turn} raycast={noRaycast} renderOrder={11}>
      <circleGeometry args={[radius, 20]} />
      <meshBasicMaterial color={color} depthTest={false} />
    </mesh>
  )
}

/** The closed outline, filled faintly on its face. */
function Fill({ face, points }: { face: Face; points: readonly Vec2[] }) {
  const geometry = useMemo(() => {
    // Laid out in (along, up), then each corner taken to its place on the face.
    const flat = new ShapeGeometry(new Shape(points.map((p) => new Vector2(p.x, p.z))))
    const position = flat.getAttribute('position')
    for (let i = 0; i < position.count; i++) position.setXYZ(i, ...faceWorld(face, { x: position.getX(i), z: position.getY(i) }, LIFT))
    flat.computeBoundingSphere()
    return flat
  }, [face, points])
  return (
    <mesh name="knife-fill" geometry={geometry} raycast={noRaycast} renderOrder={10}>
      <meshBasicMaterial color={HANDLE_COLOR} transparent opacity={FILL_OPACITY} depthWrite={false} side={DoubleSide} />
    </mesh>
  )
}

export function KnifeTool() {
  const doc = useHouse((s) => s.doc)
  const outline = useKnife((s) => s.outline)
  const cursor = useKnife((s) => s.cursor)
  const push = useKnife((s) => s.push)
  const face = useMemo(() => (outline ? faceOf(doc, outline.face) : cursor ? faceOf(doc, cursor.face) : null), [doc, outline, cursor])
  // The prism the held arrow would make, for its preview.
  const preview = useMemo(() => {
    const result = push === null || !face ? null : pushed(push, face.thickness)
    return outline && face && result ? knifePrism(doc, face, outline.points, result, 'knife-preview') : null
  }, [doc, outline, face, push])
  // The cut follows the push as it is held (SPEC v10 Q18).
  useEffect(() => void (preview && setCutPreview([preview])), [preview])
  if (!face) return null

  const points = outline?.points ?? []
  if (outline?.closed) {
    const centre = faceWorld(face, outlineCentre(points))
    const loop = [...points, points[0]].map((p) => faceWorld(face, p, LIFT))
    return (
      <>
        <Fill face={face} points={points} />
        <Line points={loop} color={HANDLE_COLOR} lineWidth={2} raycast={noRaycast} />
        {points.map((p, i) => (
          <Dot key={i} face={face} at={p} radius={POINT_RADIUS} color={HANDLE_COLOR} />
        ))}
        {preview ? <ShapeGhost shape={preview} /> : null}
        <PushArrow
          centre={{ x: centre[0], y: centre[1], z: centre[2] }}
          out={{ x: face.out.x, y: 0, z: face.out.z }}
          value={0}
          onWall={face.thickness}
          held={push}
          onDrag={(value) => useKnife.setState({ push: value })}
          onEnd={knifePush}
          label="Knife"
        />
      </>
    )
  }

  const step = cursor ? knifeStep(cursor) : null
  const color = step === 'refused' ? COLOR_INVALID : HANDLE_COLOR
  // Through the pointer, and round to the first point when the click there would close the outline.
  const path = cursor && step !== 'same' ? [...points, cursor.at] : points
  return (
    <>
      {path.length >= 2 ? <Line points={path.map((p) => faceWorld(face, p, LIFT))} color={color} lineWidth={2} raycast={noRaycast} /> : null}
      {points.map((p, i) => (
        <Dot key={i} face={face} at={p} radius={POINT_RADIUS} color={step === 'close' && i === 0 ? COLOR_POP : color} />
      ))}
      {cursor ? <Dot face={face} at={cursor.at} radius={CURSOR_RADIUS} color={step === 'refused' ? COLOR_INVALID : COLOR_POP} /> : null}
    </>
  )
}
