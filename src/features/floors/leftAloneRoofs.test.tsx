// v57 (letting go in time): houses changed by their roofs, repeats and storeys, and by how their walls stand, draw what they draw when nothing was kept (leftAloneKit.tsx).
import { vi } from 'vitest'
import { leavesAlone, PAGE_STEPS, ROOF_STEPS } from './leftAloneKit'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

leavesAlone([...Object.keys(ROOF_STEPS), ...Object.keys(PAGE_STEPS)], 8, 40)
