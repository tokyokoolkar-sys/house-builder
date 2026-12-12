// The roof styles the cards offer (SPEC v15 rule 16: hip, shed and butterfly join them).
import type { RoofStyle } from '../../core/types'

/** The styles in the order the cards show them, with what each needs of an outline when it cannot be chosen. */
export const ROOF_STYLE_CHOICES: { style: RoofStyle; label: string; needs?: string }[] = [
  { style: 'flat', label: 'Flat' },
  { style: 'gable', label: 'Gable', needs: 'needs 4 straight edges in a rectangle' },
  { style: 'hip', label: 'Hip', needs: 'needs straight edges' },
  // v17: a mansard stands on any outline a hip does (SPEC v17 rule 11).
  { style: 'mansard', label: 'Mansard', needs: 'needs straight edges' },
  { style: 'shed', label: 'Shed', needs: 'needs 4 straight edges in a rectangle' },
  { style: 'butterfly', label: 'Butterfly', needs: 'needs 4 straight edges in a rectangle' },
  { style: 'cone', label: 'Cone', needs: 'needs a round outline' },
]
