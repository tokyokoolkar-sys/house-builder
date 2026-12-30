import { Canvas } from '@react-three/fiber'
import { lazy, Suspense, useRef } from 'react'
import type { Group } from 'three'
import { useUI } from '../core/ui'
import { ViewLock } from '../features/view/ViewLock'
import { allFeatures } from '../hud/tools'
import { CameraRig } from './CameraRig'
import { FAR, START_POSITION } from './cameraView'
import { Diorama, FloatShadow } from './Diorama'
import { Effects } from './Effects'
import { GIMount } from './gi/GIMount'
import { CatalogHost } from '../features/catalog/CatalogHost'
import { Grid } from './Grid'
import { GroupLayer } from './GroupLayer'
import { PlacingLayer } from './PlacingLayer'
import { refParams } from './refMode'
import { PageRest } from './PageRest'
import { GroundCatcher } from './GroundCatcher'
import { LevelArrows } from './LevelArrows'
import { LinesAhead } from './lines/LinesAhead'
import { MoveAhead } from './MoveAhead'
import { HandsAhead } from '../features/bar/HandsAhead'
import { PointerTracker } from './PointerTracker'
import { TouchGuard } from './TouchGuard'
import { Lighting } from './sky/Lighting'
import { Meter } from './meter/Meter'
import { meterRequested } from './meter/meterStore'
import { rendererChoice } from './renderer'

/** WebGPU (ROADMAP B4, the default where the browser has an adapter): its renderer and effects load only when chosen. */
const WEBGPU = rendererChoice() === 'webgpu'
const EffectsGPU = lazy(() => import('./EffectsGPU').then((module) => ({ default: module.EffectsGPU })))
// R3F always passes the page's canvas element here (its own canvas type comes from three's typings).
const webgpuRenderer = async ({ canvas }: { canvas: object }) => {
  const { createWebGPURenderer } = await import('./webgpuRenderer')
  return createWebGPURenderer(canvas as HTMLCanvasElement, meterRequested())
}

/** Hidden by the grid button (G) and in view mode; snapping does not depend on it (SPEC v8.1 Q3). */
function ShownGrid() {
  const shown = useUI((s) => s.gridShown && !s.viewing)
  return shown ? <Grid /> : null
}

/**
 * The level arrow, the group gestures, and placing and double-click listen to the page rather than to
 * meshes, so ViewLock cannot silence them: view mode takes them out.
 */
function EditingLayers() {
  const viewing = useUI((s) => s.viewing !== null)
  return viewing ? null : (
    <>
      <LevelArrows />
      <GroupLayer />
      <PlacingLayer />
    </>
  )
}

export function Scene() {
  const content = useRef<Group>(null)
  return (
    <Canvas
      className="scene-canvas"
      // 'percentage' is PCFShadowMap, which three softens with shadow.radius.
      shadows="percentage"
      dpr={[1, 1.75]}
      camera={{ position: START_POSITION, fov: 35, near: 0.5, far: FAR }}
      gl={WEBGPU ? webgpuRenderer : { antialias: false }}
      role="region"
      aria-label="3D view of the building lot"
      // v21: three's transmission pass (New's patterned and frosted glass) drawn at half size (SPEC v21 rule R6).
      onCreated={({ gl }) => {
        gl.transmissionResolutionScale = 0.5
      }}
    >
      {/* Classic's backdrop and lights, or New's sun and sky (SPEC v21 21c). */}
      <Lighting content={content} />
      <CameraRig />
      <GroundCatcher />
      <FloatShadow />
      <group ref={content}>
        <Diorama />
        {/* Keyed by place: the list is fixed, and a feature may have no tool of its own (voids). */}
        {allFeatures.map(({ Layer }, index) => (
          <Layer key={index} />
        ))}
      </group>
      {/* The build grid is a tool aid; reference pictures show the house alone. */}
      {refParams() ? null : <ShownGrid />}
      <EditingLayers />
      <ViewLock />
      <PointerTracker content={content} />
      <CatalogHost />
      <TouchGuard />
      {meterRequested() ? <Meter /> : null}
      {/* v51: a still page draws less often; not while it is measured or pictured. */}
      {meterRequested() || refParams() ? null : <PageRest />}
      {refParams() ? null : <MoveAhead />}
      {refParams() ? null : <HandsAhead />}
      {/* postprocessing is WebGL only: the trial draws its effects with three's node passes. */}
      {WEBGPU ? (
        <>
          <Suspense fallback={null}>
            <EffectsGPU />
            <LinesAhead />
          </Suspense>
          {/* v29 DDGI, "Bounced light": nothing of it loads unless the setting is On and New is drawn. */}
          <GIMount content={content} />
        </>
      ) : (
        <Effects />
      )}
    </Canvas>
  )
}
