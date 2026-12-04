import { Spherical, Vector3 } from 'three'

const DEG = Math.PI / 180

export const MIN_DISTANCE = 6
export const MAX_DISTANCE = 60
export const MIN_POLAR = 10 * DEG
export const MAX_POLAR = 80 * DEG
/** "0" for the top-down view; exactly 0 would lose the azimuth. */
export const TOP_POLAR = 1e-4

// Far enough to see the whole floating block, soil showing on two sides.
export const START_POSITION = new Vector3().setFromSpherical(new Spherical(54, 57 * DEG, 36 * DEG))
/** how long the top-down toggle takes */
export const TRANSITION_SECONDS = 0.55

/** Where the camera is, relative to the point it orbits. */
export interface CameraView {
  radius: number
  polar: number
  azimuth: number
  target: Vector3
}

export function readView(position: Vector3, target: Vector3): CameraView {
  const s = new Spherical().setFromVector3(position.clone().sub(target))
  return { radius: s.radius, polar: s.phi, azimuth: s.theta, target: target.clone() }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** t in [0, 1]; the azimuth turns the short way round. */
export function mixViews(from: CameraView, to: CameraView, t: number): CameraView {
  const turn = Math.atan2(Math.sin(to.azimuth - from.azimuth), Math.cos(to.azimuth - from.azimuth))
  return {
    radius: lerp(from.radius, to.radius, t),
    polar: lerp(from.polar, to.polar, t),
    azimuth: from.azimuth + turn * t,
    target: from.target.clone().lerp(to.target, t),
  }
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** The view the app opens with: START_POSITION, orbiting the lot centre. */
export const START_VIEW: CameraView = readView(START_POSITION, new Vector3())

export interface TopDownState {
  /** the toggle value already acted on */
  topDown: boolean
  /** where to go back to; never a top-down view */
  saved: CameraView | null
  move: { from: CameraView; to: CameraView; progress: number } | null
}

export const initialTopDown: TopDownState = { topDown: false, saved: null, move: null }

/** The orbit controls cannot go below MIN_POLAR, so anything flatter is a top view. */
const isTopView = (view: CameraView) => view.polar < MIN_POLAR - 1e-3

function startMove(state: TopDownState, topDown: boolean, current: CameraView): TopDownState {
  // A second T before arriving keeps the view saved the first time.
  const saved = state.saved ?? (topDown && !isTopView(current) ? current : null)
  const to = topDown ? { ...current, polar: TOP_POLAR } : (saved ?? START_VIEW)
  return { topDown, saved, move: { from: current, to, progress: 0 } }
}

/**
 * One frame of the top-down toggle. `view` is where to put the camera, or null
 * when there is nothing to animate; `settled` is true on the arriving frame.
 */
export function stepTopDown(
  state: TopDownState,
  topDown: boolean,
  current: CameraView,
  delta: number,
): { state: TopDownState; view: CameraView | null; settled: boolean } {
  const next = topDown === state.topDown ? state : startMove(state, topDown, current)
  const { move } = next
  if (!move) return { state: next, view: null, settled: false }

  const progress = Math.min(1, move.progress + delta / TRANSITION_SECONDS)
  const view = mixViews(move.from, move.to, easeInOut(progress))
  if (progress < 1) return { state: { ...next, move: { ...move, progress } }, view, settled: false }
  return { state: { topDown, saved: topDown ? next.saved : null, move: null }, view, settled: true }
}
