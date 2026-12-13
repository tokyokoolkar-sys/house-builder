import { LOT_DEPTH } from '../core/constants'

// The lot's soil, shared by the Diorama and the v23 street's ground round it.
// Top to bottom; the thicknesses add up to LOT_DEPTH.
export const BANDS = [
  { thickness: 0.22, base: '#92a866', flecks: ['#a9bd78', '#7e9455', '#bcc884'], count: 9000, repeat: [4, 4] },
  { thickness: 0.28, base: '#a9744d', flecks: ['#c0905f', '#8d5d3d'], count: 1400, repeat: [8, 1] },
  { thickness: 0.34, base: '#8a5a3c', flecks: ['#a77552', '#6f452e', '#c19a74'], count: 900, repeat: [8, 1] },
  { thickness: LOT_DEPTH - 0.84, base: '#6b442f', flecks: ['#83563b', '#54321f'], count: 1200, repeat: [8, 1] },
] as const
