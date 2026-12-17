// v36 (SPEC v36 rules 2 and 6): what a driver gives a copy at (x, y) on its face, and the eases. Pure: no React, no
// three. Face metres: x along from the face's start (the wall's start node), y up from its bottom.
import { FACADE_CLEAR, FACADE_PATTERN } from '../../../core/constants'
import { imageBytes } from '../../../core/facadePattern'
import type { FacadeDriver, FacadeEase, FacadePattern, Vec2 } from '../../../core/types'
import { valueNoise } from './noise'

/** A rectangle on the face. */
export interface FaceRect {
  x0: number
  y0: number
  x1: number
  y1: number
}
/** One face a pattern covers: its size and its openings (their own outlines; the clear space is added here). */
export interface PatternFace {
  length: number
  height: number
  openings: FaceRect[]
  /** v38 (SPEC v38 rule 13): face metres where the face starts, `length` before its end; 0 when left out (a wrap's may be below) */
  start?: number
}
/** A face as the drivers see it: with the pattern's band, when it has one. */
export type DriverFace = PatternFace & { band?: FacadePattern['band'] }

const clamp01 = (t: number) => (Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0)

/** An ease of t (pulled into 0..1): linear, in (t²), out, in and out (smoothstep), or a step at a half. */
export function ease(kind: FacadeEase, t: number): number {
  const s = clamp01(t)
  switch (kind) {
    case 'in':
      return s * s
    case 'out':
      return 1 - (1 - s) * (1 - s)
    case 'inOut':
      return s * s * (3 - 2 * s)
    case 'step':
      return s >= 0.5 ? 1 : 0
    default:
      return s
  }
}

/** The face, from its start to its end, as a rectangle. */
export const faceRect = (face: PatternFace): FaceRect => {
  const start = face.start ?? 0
  return { x0: start, y0: 0, x1: start + face.length, y1: face.height }
}

/** The band, or else the whole face, as a rectangle. */
export const regionOf = (face: DriverFace): FaceRect =>
  face.band ? { x0: face.band.x0, y0: face.band.y0, x1: face.band.x1, y1: face.band.y1 } : faceRect(face)

/** An opening's clear rectangle: FACADE_CLEAR round it. */
export const clearOf = (o: FaceRect): FaceRect => ({ x0: o.x0 - FACADE_CLEAR, y0: o.y0 - FACADE_CLEAR, x1: o.x1 + FACADE_CLEAR, y1: o.y1 + FACADE_CLEAR })

/** 1 at distance 0, falling straight to 0 at `radius` and beyond. */
const falloff = (distance: number, radius: number) => clamp01(1 - distance / Math.max(radius, FACADE_PATTERN.radius.min))

/** How far (x, y) lies from the segment p–q, with points as Vec2 (x along, z up). */
function segmentDistance(x: number, y: number, p: Vec2, q: Vec2): number {
  const dx = q.x - p.x
  const dy = q.z - p.z
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq > 0 ? clamp01(((x - p.x) * dx + (y - p.z) * dy) / lengthSq) : 0
  return Math.hypot(x - (p.x + dx * t), y - (p.z + dy * t))
}

/** How far (x, y) lies outside a rectangle; 0 inside it. */
const rectDistance = (x: number, y: number, r: FaceRect) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1))

/** The decoded bytes of each image driver, kept as long as the driver is. */
const decoded = new WeakMap<object, Uint8Array | null>()
function bytesOf(driver: Extract<FacadeDriver, { kind: 'image' }>): Uint8Array | null {
  if (!decoded.has(driver)) decoded.set(driver, imageBytes(driver))
  return decoded.get(driver) ?? null
}

/** An image's grey at (u, v) over its rectangle, 0..1, read between its pixels' centres; v up (its first row is the top). */
function sampleImage(bytes: Uint8Array, width: number, height: number, u: number, v: number): number {
  const px = Math.min(width - 1, Math.max(0, clamp01(u) * width - 0.5))
  const py = Math.min(height - 1, Math.max(0, (1 - clamp01(v)) * height - 0.5))
  const x0 = Math.floor(px)
  const y0 = Math.floor(py)
  const x1 = Math.min(width - 1, x0 + 1)
  const y1 = Math.min(height - 1, y0 + 1)
  const fx = px - x0
  const fy = py - y0
  const at = (x: number, y: number) => bytes[y * width + x] / 255
  const top = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * fx
  const bottom = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * fx
  return top + (bottom - top) * fy
}

/** A driver's value 0..1 at (x, y) on the face (SPEC v36 rule 2). Every input is guarded: a bad one gives 0. */
export function driverValue(driver: FacadeDriver, x: number, y: number, face: DriverFace): number {
  switch (driver.kind) {
    case 'constant':
      return clamp01(driver.value)
    case 'wave': {
      const a = (driver.direction * Math.PI) / 180
      const along = x * Math.cos(a) + y * Math.sin(a)
      const length = Math.max(driver.length, FACADE_PATTERN.waveLength.min)
      return clamp01(0.5 + 0.5 * Math.sin(2 * Math.PI * (along / length + driver.phase)))
    }
    case 'point':
      return falloff(Math.hypot(x - driver.x, y - driver.y), driver.radius)
    case 'curve': {
      const { points } = driver
      if (points.length === 0) return 0
      let nearest = Math.hypot(x - points[0].x, y - points[0].z)
      for (let i = 1; i < points.length; i++) nearest = Math.min(nearest, segmentDistance(x, y, points[i - 1], points[i]))
      return falloff(nearest, driver.radius)
    }
    case 'noise': {
      const scale = Math.max(driver.scale, FACADE_PATTERN.noiseScale.min)
      return valueNoise(x / scale, y / scale, Math.round(driver.seed))
    }
    case 'height': {
      const r = regionOf(face)
      return r.y1 - r.y0 > 0 ? clamp01((y - r.y0) / (r.y1 - r.y0)) : 0
    }
    case 'openings': {
      let value = 0
      for (const opening of face.openings) value = Math.max(value, falloff(rectDistance(x, y, clearOf(opening)), driver.radius))
      return value
    }
    case 'image': {
      const bytes = bytesOf(driver)
      const r = regionOf(face)
      if (!bytes || r.x1 - r.x0 <= 0 || r.y1 - r.y0 <= 0) return 0
      return sampleImage(bytes, driver.width, driver.height, (x - r.x0) / (r.x1 - r.x0), (y - r.y0) / (r.y1 - r.y0))
    }
    default:
      return 0
  }
}
