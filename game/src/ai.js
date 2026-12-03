// Rival drivers for Coastline GP. Each AI follows the racing line (the
// centreline plus its own lateral offset) and brakes for corners ahead, with
// its own pace, braking style and wobble — and light rubber-banding, so the
// field stays close for a whole race instead of spreading out.
//   Mara — late braker: brakes latest, quickest, but wobbles wide.
//   Juno — smooth: metronome pace, never makes a mistake, never surprises.
//   Kip  — wild: erratic line, sometimes brilliant, sometimes in the sand.
//   Rex  — opportunist: pounces on mistakes, hunts the slipstream.
//   Ivy  — clean: never touches a kerb, quickest through the twisty bits.

import { lateralOffset, totalProgress } from './tracks.js';
import { makeCar, resetCarToTrack, stepCar, checkLap, cornerTargetSpeed } from './car.js';

export const AI_DEFS = [
  {
    name: 'Mara', model: 'Dart RS', shape: 'hatch',
    bio: 'Late braker — dives in deep, wobbles wide',
    color: '#37d67a', dark: '#14663a', topSpeed: 410, accel: 330, grip: 3.3, brake: 760,
    pace: 0.97, offset: -26, brakeStyle: 1.06, wobble: 9,
  },
  {
    name: 'Juno', model: 'Falcon S', shape: 'proto',
    bio: 'Smooth — metronome pace, never a mistake',
    color: '#c77dff', dark: '#5a2d91', topSpeed: 400, accel: 320, grip: 3.3, brake: 760,
    pace: 0.94, offset: 24, brakeStyle: 0.98, wobble: 4,
  },
  {
    name: 'Kip', model: 'Comet GT', shape: 'gt',
    bio: 'Wild — brilliant one lap, in the sand the next',
    color: '#f4f4f4', dark: '#8a8a8a', topSpeed: 390, accel: 310, grip: 3.2, brake: 740,
    pace: 0.90, offset: 0, brakeStyle: 1.0, wobble: 16,
  },
  {
    name: 'Rex', model: 'Falcon S', shape: 'proto',
    bio: 'Opportunist — hunts the slipstream, pounces on mistakes',
    color: '#ff9f1c', dark: '#8a5200', topSpeed: 415, accel: 325, grip: 3.35, brake: 750,
    pace: 0.95, offset: 12, brakeStyle: 1.02, wobble: 7,
  },
  {
    name: 'Ivy', model: 'Dart RS', shape: 'hatch',
    bio: 'Clean — never touches a kerb, quickest in the twisty bits',
    color: '#2ec4b6', dark: '#0f5f58', topSpeed: 395, accel: 335, grip: 3.5, brake: 780,
    pace: 0.92, offset: -12, brakeStyle: 0.96, wobble: 5,
  },
];

export function makeRivals(track, startSample) {
  return AI_DEFS.map((def, i) => {
    const car = makeCar(def, 0, 0, 0);
    car.name = def.name;
    const back = (startSample - 90 - i * 55 + track.samples.length) % track.samples.length;
    resetCarToTrack(car, track, back, def.offset);
    car.pace = def.pace;
    car.wobble = Math.random() * Math.PI * 2;
    car.isAI = true;
    car.boostUntil = 0; // seconds (race clock): NITRO burst window
    car.boostCooldownUntil = 0;
    return car;
  });
}

// Steer an AI car toward a point ahead on its racing line, correcting back
// toward the line when it drifts wide so it never chords across a corner.
// gapToPlayer is the rival's total progress minus the player's (px): ahead
// is positive. Rubber-banding: a rival far ahead eases off, one far behind
// digs in, so the field stays within a few seconds all race.
// NITRO: a rival trailing the player fires a burst on a straight to close
// back up — never on a corner, never twice inside 8 s — so the race never
// goes quiet once the player pulls away.
export function stepRival(car, track, dt, t, gapToPlayer = 0) {
  const look = 18;
  const targetIdx = (car.sample + look) % track.samples.length;
  const p = track.samples[targetIdx];
  const wob = Math.sin(t * 0.7 + car.wobble) * car.def.wobble;
  const lat = lateralOffset(track, car.sample, car.x, car.y);
  const wantLat = car.def.offset + wob - lat * 0.7;
  const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
  const tx = p.x + nx * wantLat;
  const ty = p.y + ny * wantLat;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const input = { up: true, down: false, left: diff < -0.04, right: diff > 0.04, handbrake: false };
  // Rubber-band: +/- 7% pace over a ~1400 px gap, clamped.
  const band = Math.max(0.93, Math.min(1.07, 1 - gapToPlayer * 0.00005));
  const effPace = car.pace * band;
  // Brake for the corner ahead: the sharper the turn, the earlier the lift.
  // brakeStyle > 1 brakes later (Mara), < 1 brakes earlier (Juno).
  const cornerSpeed = cornerTargetSpeed(track, car.sample, 40) * car.def.brakeStyle;
  if (Math.abs(car.speed) > cornerSpeed * effPace) input.up = false;
  if (Math.abs(car.speed) > cornerSpeed * effPace + 60) input.down = true;
  // NITRO: trailing on a straight, charge ready, cooldown over — burst.
  if (gapToPlayer < -250 && cornerSpeed > 380 && car.nitro > 20 && t > (car.boostCooldownUntil || 0)) {
    car.boostUntil = t + 1.6;
    car.boostCooldownUntil = t + 8;
  }
  car.boosting = t < (car.boostUntil || 0) && car.nitro > 0;
  if (car.boosting) {
    car.nitro -= 30 * dt;
    car.topSpeedMul = 1.18;
    input.up = true;
  } else {
    car.topSpeedMul = 1;
    car.nitro = Math.min(100, car.nitro + 4 * dt); // slow trickle back
  }
  stepCar(car, input, track, dt);
}

// Race position: laps first, then distance along the track.
export function racePosition(cars, track) {
  // Rank by total race progress, not raw progress: raw progress wraps
  // at the start line, so at the green light a car still on the grid
  // (progress ~ track length) would outrank a car that just crossed it
  // (progress ~ 0). totalProgress (v4 grid fix) is monotonic through
  // the line, so the order is stable from the green light on.
  const prog = (c) => (track ? totalProgress(c, track) : (Math.max(0, c.lap - 1) * 1e9 + c.progress));
  const order = [...cars].sort((a, b) => {
    const la = a.finished ? 99 : a.lap, lb = b.finished ? 99 : b.lap;
    if (la !== lb) return lb - la;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    return prog(b) - prog(a);
  });
  return order;
}

// Gap between two cars in seconds, from progress and the leader's speed.
// The leader's speed is the denominator for every row, so a standings
// board stays monotonic with distance — a slower chaser braking for a
// corner must not read as further back than a car ahead of it.
export function gapSeconds(chaser, leader, track) {
  const d = totalProgress(leader, track) - totalProgress(chaser, track);
  const speed = Math.max(60, Math.abs(leader.speed));
  return d / speed;
}

export { checkLap };
