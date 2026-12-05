// The hand-designed layout of the Vale of Merrowdale: places, roads, river.
export const WORLD = { size: 640, half: 320, play: 268 };

export const PLACES = {
  spawn: { x: -138, z: 104, name: 'Highwold Ridge' },
  village: { x: -8, z: 6, r: 46, name: 'Merrowdale' },
  plaza: { x: -8, z: 6, r: 13 },
  chapel: { x: -16, z: -44 },
  bridge: { x: 39, z: 9 },
  watchtower: { x: 92, z: 30, name: 'Eastwatch' },
  windmill: { x: -78, z: -52, name: 'Millhill' },
  quarry: { x: -190, z: -48, r: 34, name: 'The Old Quarry' },
  camp: { x: 150, z: -96, r: 30, name: 'Pinewood Hollow' },
  ruins: { x: 172, z: 96, r: 34, name: 'The Sunken Ruins' },
  castle: { x: -30, z: -212, r: 40, name: 'The Hollow Keep' },
  meadow: { x: -70, z: 168, r: 44, name: 'Southmead' },
  lake: { x: 70, z: 205, r: 46, name: 'Mirrormere' },
  farmW: { x: -92, z: 34 },
  farmE: { x: 76, z: -54 },
  graveyard: { x: 10, z: -52 },
};

// Roads: polylines with width. Village roads are cobbled near the plaza.
export const ROADS = [
  { w: 3.4, pts: [[-138, 104], [-118, 86], [-92, 64], [-62, 42], [-36, 22], [-8, 6]] },
  { w: 3.8, pts: [[-8, 6], [14, 8], [28, 9], [52, 9], [72, 12], [100, 16]] },
  { w: 3.0, pts: [[100, 16], [122, 38], [148, 66], [172, 96]] },
  { w: 3.0, pts: [[100, 16], [112, -18], [130, -56], [150, -92]] },
  { w: 3.4, pts: [[-8, 6], [-12, -20], [-16, -44], [-20, -80], [-24, -122], [-26, -162], [-30, -196]] },
  { w: 3.0, pts: [[-8, 6], [-40, -6], [-70, -22], [-110, -34], [-150, -42], [-186, -48]] },
  { w: 2.6, pts: [[-70, -22], [-76, -40], [-78, -52]] },
  { w: 3.0, pts: [[-8, 6], [-14, 40], [-30, 84], [-50, 124], [-66, 160]] },
  { w: 2.6, pts: [[72, 12], [76, -20], [76, -54]] },
  { w: 2.4, pts: [[-30, 84], [0, 124], [22, 160], [28, 178]] },
  { w: 2.4, pts: [[52, 9], [92, 30]] },
];

// River from the northern mountains to Mirrormere in the south.
export function riverX(z) {
  return 38 + 20 * Math.sin(z * 0.0105 + 0.4) + 8 * Math.sin(z * 0.029 + 2.1) - 14 * Math.sin(z * 0.004);
}
export function riverWidth(z) { return 7.5 + 2.5 * Math.sin(z * 0.02) + (z > 140 ? (z - 140) * 0.05 : 0); }
export function waterLevel(z) { return 1.2 - z * 0.0028; }
export const RIVER_Z0 = -300, RIVER_Z1 = 172;

// Flattened building pads etc. get registered here by world builders before terrain bake.
export const PADS = [];
export function addPad(x, z, rx, rz, rot, height = null, blend = 4) {
  PADS.push({ x, z, rx, rz, rot, height, blend });
}

// Wheat fields (rotated rectangles).
export const FIELDS = [
  { x: -104, z: 40, w: 44, d: 28, rot: 0.25 },
  { x: -60, z: 72, w: 36, d: 24, rot: 0.6 },
  { x: -122, z: 4, w: 30, d: 40, rot: -0.15 },
  { x: 86, z: -38, w: 34, d: 26, rot: 0.1 },
  { x: 66, z: -80, w: 30, d: 22, rot: -0.3 },
  { x: -36, z: 122, w: 26, d: 30, rot: 0.4 },
  { x: 18, z: 58, w: 30, d: 22, rot: -0.2 },
];

export function inRect(px, pz, r, margin = 0) {
  const c = Math.cos(r.rot), s = Math.sin(r.rot);
  const dx = px - r.x, dz = pz - r.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= r.w / 2 + margin && Math.abs(lz) <= r.d / 2 + margin;
}
