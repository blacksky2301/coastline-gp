// Track definitions and spline geometry for Coastline GP.
// A track is a closed loop of control points; buildTrack samples a smooth
// Catmull-Rom centreline and precomputes cumulative distance so the race can
// measure lap progress, find the nearest point, and draw the road.
// Each track carries its own palette (the sunset coast is warm, the cliffs
// are dusk green, the lighthouse loop is dusk blue), its sea rectangles
// (the coast the track runs beside), and its named corners — the names the
// HUD calls out and the asphalt signs paint on the road.

export const TRACK_HALF_WIDTH = 58;

export const TRACKS = [
  {
    id: 'sunset-coast',
    name: 'Sunset Coast Loop',
    blurb: 'Fast sweepers, one hairpin, sea breeze',
    laps: 3,
    palette: {
      grassA: '#7fa050', grassB: '#688c42', sand: '#e0b878', sea: '#2a6f8e',
      seaDeep: '#1d5670', asphalt: '#3a414d', asphalt2: '#454e5c',
      kerb: '#c0392b', line: '#ffd23f', rock: '#8a7a5e',
    },
    // Sea down the world's west edge, beach band on its inner side.
    sea: [{ x0: 0, y0: 0, x1: 200, y1: 1750, beach: 'e' }],
    corners: [
      { at: 0.15, name: 'PALM SWEEPER' },
      { at: 0.40, name: 'CLIFF BEND' },
      { at: 0.55, name: 'SUNSET KINK' },
      { at: 0.76, name: 'HAIRPIN 7' },
    ],
    points: [
      [300, 700], [520, 420], [900, 300], [1350, 330], [1750, 260],
      [2100, 420], [2250, 700], [2150, 1000], [1850, 1180], [1500, 1080],
      [1250, 1300], [950, 1420], [600, 1300], [350, 1050],
    ],
  },
  {
    id: 'cliff-hairpins',
    name: 'Cliff Hairpins',
    blurb: 'Slow, twisty, brake early or eat the wall · RAIN',
    laps: 3,
    rain: true, // the wet race: rain streaks, a slick reflective road, less grip
    palette: {
      grassA: '#55703f', grassB: '#46603a', sand: '#c9a06a', sea: '#1e4e66',
      seaDeep: '#153c50', asphalt: '#33363e', asphalt2: '#3d414c',
      kerb: '#c0392b', line: '#ffd23f', rock: '#7a7568',
    },
    sea: [{ x0: 0, y0: 0, x1: 170, y1: 1750, beach: 'e' }],
    corners: [
      { at: 0.14, name: 'SNAKE BEND' },
      { at: 0.38, name: 'CLIFF HAIRPIN' },
      { at: 0.58, name: 'ROCK GARDEN' },
      { at: 0.82, name: 'WALL RIDER' },
    ],
    points: [
      [420, 800], [700, 380], [1150, 300], [1600, 420], [2050, 350],
      [2280, 650], [2050, 950], [1650, 800], [1450, 1150], [1750, 1350],
      [1250, 1450], [800, 1250], [950, 950], [550, 1050],
    ],
  },
  {
    id: 'lighthouse-loop',
    name: 'Lighthouse Loop',
    blurb: 'Long straight, double hairpin round the lighthouse',
    laps: 3,
    palette: {
      grassA: '#46686a', grassB: '#38585e', sand: '#b99f78', sea: '#17456b',
      seaDeep: '#0f3350', asphalt: '#2f3542', asphalt2: '#39404f',
      kerb: '#3f6fb5', line: '#9fd0ff', rock: '#6a7280',
    },
    // Sea west, and a bay east where the lighthouse stands in the water.
    sea: [
      { x0: 0, y0: 0, x1: 170, y1: 1750, beach: 'e' },
      { x0: 2400, y0: 0, x1: 2500, y1: 1750, beach: 'w' },
    ],
    corners: [
      { at: 0.18, name: 'HARBOUR HAIRPIN' },
      { at: 0.42, name: 'LIGHTHOUSE HAIRPIN' },
      { at: 0.62, name: 'BEACON BEND' },
      { at: 0.82, name: 'DUSK KINK' },
    ],
    points: [
      [350, 900], [750, 1120], [1250, 1280], [1750, 1320], [2120, 1180],
      [2330, 950], [2290, 640], [2050, 470], [1720, 600], [1380, 480],
      [980, 400], [580, 470], [380, 680],
    ],
  },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed spline into a dense centreline with per-point heading.
export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const samples = [];
  const perSeg = 26;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < perSeg; k++) samples.push(catmullRom(p0, p1, p2, p3, k / perSeg));
  }
  let total = 0;
  const raw = samples.slice(); // distances first: replacing samples in place would corrupt the last segment
  for (let i = 0; i < samples.length; i++) {
    const a = raw[i], b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.hypot(dx, dy);
    samples[i] = { x: a[0], y: a[1], dist: total, angle: Math.atan2(dy, dx) };
    total += d;
  }
  const track = { def, samples, length: total, laps: def.laps, palette: def.palette };
  // Named corners with the speed a car can carry through them.
  track.corners = def.corners.map((c) => {
    const idx = Math.floor(c.at * samples.length) % samples.length;
    return { ...c, sample: idx, targetSpeed: cornerTargetSpeed(track, idx, 40) };
  });
  return track;
}

// Index of the centreline sample nearest to (x, y), searching near a hint index.
export function nearestSample(track, x, y, hint) {
  const s = track.samples, n = s.length;
  let best = hint, bestD = Infinity;
  const window = 60;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = s[i].x - x, dy = s[i].y - y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// Signed lateral offset from the centreline (positive = left of travel direction).
export function lateralOffset(track, idx, x, y) {
  const p = track.samples[idx];
  const dx = x - p.x, dy = y - p.y;
  const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
  return dx * nx + dy * ny;
}

// Curvature ahead of a sample: average heading change over the next stretch.
export function curvatureAhead(track, idx, lookAhead) {
  const s = track.samples, n = s.length;
  let turn = 0;
  for (let i = 0; i < lookAhead; i += 4) {
    const a1 = s[(idx + i) % n].angle;
    const a2 = s[(idx + i + 4) % n].angle;
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    turn += d;
  }
  return turn;
}

// How fast a car can take the corner ahead: tighter radius, slower entry.
// Radius comes from the heading change over the next stretch of centreline;
// the stretch is short so a single hairpin is not averaged away.
export function cornerTargetSpeed(track, idx, lookAhead = 35) {
  const turn = Math.abs(curvatureAhead(track, idx, lookAhead));
  const radius = (lookAhead * 14) / Math.max(0.08, turn); // ~14 px per sample
  return Math.min(430, 150 + radius * 0.55);
}

// The next named corner ahead of a sample, with its distance in metres
// (1 world px = 0.25 m, so a lap is a little over 2 km).
export function nextCorner(track, idx) {
  const n = track.samples.length;
  let best = null, bestD = Infinity;
  for (const c of track.corners) {
    const d = (c.sample - idx + n) % n;
    if (d < bestD) { bestD = d; best = c; }
  }
  if (!best) return null;
  const distPx = bestD * (track.length / n);
  return { ...best, distM: Math.round(distPx * 0.25) };
}

// Total race progress of a car (laps + distance), for positions and gaps.
// Grid fix (v4): a lap-1 car that has not reached the halfway checkpoint
// and sits past it on samples (the starting grid, just behind the line)
// has progress near the track length, but the lap has not begun — rank it
// just behind the line (progress minus a lap), not a lap ahead of cars
// that already crossed it. Without this, the standings invert for the
// first seconds of every race: cars still on the grid read ~13 s ahead
// of cars that just crossed the line.
export function totalProgress(car, track) {
  const n = track.samples.length;
  if (car.lap <= 1 && !car.passedMid && car.sample > Math.floor(n / 2)) {
    return car.progress - track.length;
  }
  return (Math.max(0, car.lap - 1)) * track.length + car.progress;
}
