// SPEC v57 rule 36: whose each view of settingsOfV56.json is. A kind that gets its bar takes its views off STILL_TO_COME and has them here
// under its own name: `floors` are looked at in settingsOfFloors.test.tsx. settingsOfV56.test.ts sees to it that none is forgotten.

export const VIEWS = {
  openings: [
    'door',
    'double door',
    'bare hole',
    'window',
    'low window',
    'round window',
    'arched window',
    'window in a curved wall',
    'two windows',
    'in the hand: opening',
  ],
  columns: [
    'column',
    'wall, made by Follow: Columns',
    'wall under a pitched roof, made by Follow: Columns',
    'wall, curved, made by Follow: Columns',
    'wall, edit mode, made by Follow: Columns',
    'drawn floor, made by Follow: Columns',
    'drawn floor upstairs, made by Follow: Columns',
    'in the hand: column',
  ],
  stairs: ['stair', 'spiral', 'in the hand: stair'],
  walls: [
    'wall',
    'wall under a pitched roof',
    'wall, curved',
    'wall, edit mode',
    'wall with a lower band',
    'wall with a facade that is no pattern',
    'wall that can follow the one beside it, edit mode',
    'wall, floor, roof or room that is followed',
    'in the hand: wall',
  ],
  rooms: ['room', 'room upstairs', 'in the hand: room'],
  railings: ['railing', 'screen', 'wall, made by Follow: Facade', 'wall, curved, made by Follow: Facade', 'drawn floor, made by Follow: Facade', 'in the hand: railing'],
} as const satisfies Record<string, readonly string[]>

/** Those whose own piece of v57 has yet to come; none at its end. */
export const STILL_TO_COME: readonly string[] = [
  // what a wall has made by Follow, its own kinds'
  'wall, made by Follow: Floor',
  'wall, made by Follow: Roof',
  'wall under a pitched roof, made by Follow: Floor',
  'wall under a pitched roof, made by Follow: Roof',
  'wall, curved, made by Follow: Floor',
  'wall, curved, made by Follow: Roof',
  'wall, edit mode, made by Follow: Floor',
  'wall, edit mode, made by Follow: Roof',
  // roofs and what is on them
  'roof, gable',
  'roof, flat',
  'roof, hip',
  'roof, shed',
  'roof, butterfly',
  'roof, mansard',
  'roof with a dormer',
  'in the hand: roof',
  'roof that does not follow its room',
  'window in a roof',
  // floors and the openings in them
  'drawn floor',
  'drawn floor, made by Follow: Floor above',
  'drawn floor, made by Follow: Roof',
  'drawn floor upstairs',
  'drawn floor upstairs, made by Follow: Roof',
  'opening in a floor',
  'in the hand: floor',
  'in the hand upstairs: floor',
  // furniture and plants
  'furniture',
  'plant',
  'ceiling light',
  'in the hand: furniture',
  // shapes
  'box',
  'sphere',
  'cut box',
  'outline shape',
  'in the hand: shape',
  'joined shapes',
  'shape on a wall, a floor or a roof',
  'shape on a slope',
  'outline shape, a circle or a rectangle',
  // several at once, repeats
  'repeat',
  'a wall and a column',
  'two shapes',
  // the garden and the street
  'in the hand: site',
  'in the hand: site, with a street',
  "a challenge's brief",
  // paint
  'in the hand: paint',
  // saved parts
  'a copy or a saved part to place',
  'being saved as a part',
  'saved parts',
  // the top, the storeys, an empty hand
  'in the hand: select',
  'in the hand: measure',
  'top bar, plan',
  'storeys, ground',
  'storeys, upstairs',
  'top bar, orbit',
  'top bar, elevation',
  'hidden and locked things',
  'projects',
  'reference image',
]
