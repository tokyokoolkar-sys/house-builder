// What the knife draws (SPEC v10 Q15, Q16): the outline on its face in white as it is clicked, the point under
// the pointer in pop, all of it red where a click would be refused; once closed, the push arrow at its centre and,
// while that is held, the prism it would make. The pointer reaches the knife through ShapeTool.
import { Html } from '@react-three/drei'
import { Line } from '../../../scene/lines/Line'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, Quaternion, Shape, ShapeGeometry, Vector2, Vector3 } from 'three'
import { COLOR_INVALID, COLOR_POP, HANDLE_COLOR } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { Vec2 } from '../../../core/types'
import { PushArrow } from '../PushArrow'
import { setCutPreview } from '../cut/cutStore'
import { isSloped, riseOf, standsAlong } from '../flat'
import { pushed } from '../push'
import { ShapeGhost } from '../ShapeGhost'
import { bendStep } from '../bend'
import { coneStrips, unrolled } from '../cone'
import { outlineInStrips } from '../strips'
import { faceOf, faceOut, facePath, faceWorld, type Face } from './face'
import { knifeDrawn, knifePush, knifeStep, outlineInto, useKnife } from './knifeStore'
import { hasRoom } from './seat'
import { knifePrism, outlineCentre, outlineSize } from './outline'
import { formatMetres, labelStyle } from '../../walls/label'
import { useShapeTool } from '../shapeToolStore'

/** the outline floats this far out of its face, so what it is on never hides it */
const LIFT = 0.01
const POINT_RADIUS = 0.07
const CURSOR_RADIUS = 0.05
const FILL_OPACITY = 0.25
const noRaycast = () => null
const FRONT = new Vector3(0, 0, 1)
/** the way everything runs on a cone roof (shapes/cone) */
const UP = { x: 0, y: 1, z: 0 }

/** A flat dot lying on the face, drawn over it. */
function Dot({ face, at, radius, color }: { face: Face; at: Vec2; radius: number; color: string }) {
  const { x, y, z } = faceOut(face, at)
  const turn = useMemo(() => new Quaternion().setFromUnitVectors(FRONT, new Vector3(x, y, z)), [x, y, z])
  return (
    <mesh name="knife-point" position={faceWorld(face, at, LIFT * 2)} quaternion={turn} raycast={noRaycast} renderOrder={11}>
      <circleGeometry args={[radius, 20]} />
      <meshBasicMaterial color={color} depthTest={false} />
    </mesh>
  )
}

/** An outline's triangles laid out in (along, up), divided as a curved face asks. */
function flatFill(face: Face, points: readonly Vec2[]): BufferGeometry {
  const laid = (flat: Vec2[], triangles: number[][]) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(flat.flatMap(({ x, z }) => [x, z, 0])), 3))
    return geometry.setIndex(triangles.flat())
  }
  if (face.cone) {
    const { sheet } = face.cone
    const strips = coneStrips(sheet, points)
    return laid(strips.points.map((p) => unrolled(sheet, p)), strips.triangles)
  }
  const outline = points.map((p) => new Vector2(p.x, p.z))
  if (!face.curve) return new ShapeGeometry(new Shape(outline))
  const strips = outlineInStrips(outline, bendStep(face.curve.radius))
  return laid(strips.points.map(({ x, y }) => ({ x, z: y })), strips.triangles)
}

/** The closed outline, filled faintly on its face. */
function Fill({ face, points }: { face: Face; points: readonly Vec2[] }) {
  const geometry = useMemo(() => {
    // Laid out in (along, up), then each corner taken to its place on the face.
    const flat = flatFill(face, points)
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

/** The rectangle's sides or the circle's diameter as it is drawn, at its middle. */
function SizeLabel({ face, points, round }: { face: Face; points: readonly Vec2[]; round: boolean }) {
  // Its own sides: on a cone it leans on the sheet it is drawn on.
  const side = (i: number) => formatMetres(Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z))
  return (
    <Html position={faceWorld(face, outlineCentre(points), LIFT)} center zIndexRange={[0, 0]} style={labelStyle}>
      {round ? `\u2300 ${formatMetres(outlineSize(points).x)}` : `${side(0)} \u00d7 ${side(1)}`}
    </Html>
  )
}

export function KnifeTool() {
  const doc = useHouse((s) => s.doc)
  const outline = useKnife((s) => s.outline)
  const cursor = useKnife((s) => s.cursor)
  const push = useKnife((s) => s.push)
  const draw = useShapeTool((s) => s.draw)
  const face = useMemo(() => (outline ? faceOf(doc, outline.face) : cursor ? faceOf(doc, cursor.face) : null), [doc, outline, cursor])
  const into = useMemo(() => (outline?.closed && face ? outlineInto(doc, face, outline.points) : false), [doc, outline, face])
  // The prism the held arrow would make, for its preview.
  const preview = useMemo(() => {
    const result = push === null || !face ? null : pushed(push, into, face.curve?.radius)
    return outline && face && result ? knifePrism(doc, face, outline.points, result, 'knife-preview') : null
  }, [doc, outline, face, push, into])
  // The cut follows the push as it is held (SPEC v10 Q18).
  useEffect(() => void (preview && setCutPreview([preview])), [preview])
  if (!face) return null

  const points = outline?.points ?? []
  if (outline?.closed) {
    const centre = faceWorld(face, outlineCentre(points))
    const loop = facePath(face, [...points, points[0]]).map((p) => faceWorld(face, p, LIFT))
    return (
      <>
        <Fill face={face} points={points} />
        <Line points={loop} color={HANDLE_COLOR} lineWidth={2} raycast={noRaycast} />
        {points.map((p, i) => (
          <Dot key={i} face={face} at={p} radius={POINT_RADIUS} color={HANDLE_COLOR} />
        ))}
        {preview ? <ShapeGhost shape={preview} invalid={!hasRoom(doc, preview)} /> : null}
        <PushArrow
          centre={{ x: centre[0], y: centre[1], z: centre[2] }}
          out={preview && isSloped(preview) ? standsAlong(preview) : face.cone ? UP : faceOut(face, outlineCentre(points))}
          rise={preview ? riseOf(preview) : 0}
          value={0}
          into={into}
          bend={face.curve?.radius}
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
  // Through the pointer, and round to the first point when the click there would close the outline; a rectangle or a
  // circle whole, as the second click would make it.
  const drawn = cursor && draw !== 'points' ? knifeDrawn(cursor) : null
  const path = drawn ? [...drawn, drawn[0]] : cursor && step !== 'same' && draw === 'points' ? [...points, cursor.at] : points
  return (
    <>
      {path.length >= 2 ? <Line points={facePath(face, path).map((p) => faceWorld(face, p, LIFT))} color={color} lineWidth={2} raycast={noRaycast} /> : null}
      {points.map((p, i) => (
        <Dot key={i} face={face} at={p} radius={POINT_RADIUS} color={step === 'close' && i === 0 ? COLOR_POP : color} />
      ))}
      {drawn ? <SizeLabel face={face} points={drawn} round={draw === 'circle'} /> : null}
      {cursor ? <Dot face={face} at={drawn && face.cone && draw === 'rectangle' ? drawn[2] : cursor.at} radius={CURSOR_RADIUS} color={step === 'refused' ? COLOR_INVALID : COLOR_POP} /> : null}
    </>
  )
}
