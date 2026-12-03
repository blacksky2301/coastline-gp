// Rival drivers for Coastline GP. Each AI follows the racing line (the
// centreline plus its own lateral offset) and brakes for corners ahead, with
// its own pace, braking style and wobble — and light rubber-banding, so the
// field stays close for a whole race instead of spreading out.
//   Mara — late braker: brakes latest, quickest, but wobbles wide.
//   Juno — smooth: metronome pace, never makes a mistake, never surprises.
//   Kip  — wild: erratic line, sometimes brilliant, sometimes in the sand.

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
    return car;
  });
}

// Steer an AI car toward a point ahead on its racing line, correcting back
// toward the line when it drifts wide so it never chords across a corner.
// gapToPlayer is the rival's total progress minus the player's (px): ahead
// is positive. Rubber-banding: a rival far ahead eases off, one far behind
// digs in, so the field stays within a few seconds all race.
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
  stepCar(car, input, track, dt);
}

// Race position: laps first, then distance along the track.
export function racePosition(cars) {
  const order = [...cars].sort((a, b) => {
    const la = a.finished ? 99 : a.lap, lb = b.finished ? 99 : b.lap;
    if (la !== lb) return lb - la;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    return b.progress - a.progress;
  });
  return order;
}

// Gap between two cars in seconds, from progress and the chaser's speed.
export function gapSeconds(chaser, leader, track) {
  const d = totalProgress(leader, track) - totalProgress(chaser, track);
  const speed = Math.max(60, Math.abs(chaser.speed));
  return d / speed;
}

export { checkLap };
