// The meter's report (SPEC v21 rule 2): on window.__meter for scripted runs, and in a store the overlay reads.
import { create } from 'zustand'
import type { Spread } from './stats'

export interface MeterReport {
  /** CPU milliseconds in a frame's render calls */
  cpu: Spread | null
  /** GPU milliseconds from a timer query; null where the browser has none */
  gpu: Spread | null
  /** frames in the window */
  frames: number
  renderer: string
}

declare global {
  interface Window {
    __meter?: MeterReport
  }
}

export const useMeterStore = create<{ report: MeterReport | null }>()(() => ({ report: null }))

const pair = (spread: Spread | null | undefined) => (spread ? `${spread.median.toFixed(1)} / ${spread.p95.toFixed(1)} ms` : 'n/a')

/** The overlay's two lines for a report: empty before the first frame. */
export function meterLines(report: MeterReport | null): [string, string] {
  if (!report) return ['CPU ... GPU ...', '']
  return [`CPU ${pair(report.cpu)}  GPU ${pair(report.gpu)}  (${report.frames})`, report.renderer]
}

export function publishMeter(report: MeterReport): void {
  if (typeof window !== 'undefined') window.__meter = report
  useMeterStore.setState({ report })
}

/** The meter is on only with `?fps` in the URL (SPEC v21 rule 2). */
export const meterRequested = (search: string = globalThis.location?.search ?? ''): boolean => new URLSearchParams(search).has('fps')
