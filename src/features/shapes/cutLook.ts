// How a cut that stands by itself is drawn, for one sees nothing of it but what it takes away: a faint body with its real edges (SPEC v10 Q10).
import { LineBasicMaterial, MeshBasicMaterial } from 'three'

/** its real edges, not a curve's facets */
export const CUT_EDGE_ANGLE_DEG = 20
export const CUT_BODY = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.15, depthWrite: false })
export const CUT_EDGES = new LineBasicMaterial({ color: '#ffffff' })
/** v57: one that waits: dark, as the hole it will make in what is still whole */
export const CUT_WAITS = new MeshBasicMaterial({ color: '#1d1a16', transparent: true, opacity: 0.65, depthWrite: false })
