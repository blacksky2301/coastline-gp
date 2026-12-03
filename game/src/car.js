// Car definitions and arcade driving physics for Coastline GP.
// Speed is px/s in world space; the speedometer maps it to km/h so the
// numbers on screen feel like a real car. Steering bites less at high speed,
// off-track ground drags, and a handbrake breaks the rear loose for drifts.
// Each car has its own silhouette (shape) so rivals read apart at a glance:
// the Comet is a long-nose GT, the Dart a short wide hatch, the Falcon a
// sleek low prototype. Stat bars on the menu come from these same numbers.

import { TRACK_HALF_WIDTH, nearestSample, lateralOffset, curvatureAhead } from './tracks.js';

export const CARS = [
  {
    id: 'comet', shape: 'gt',
    name: 'Comet GT',
    blurb: 'Balanced all-rounder',
    color: '#ff5347', dark: '#a11f16', topSpeed: 430, accel: 340, grip: 3.7, brake: 760,
  },
  {
    id: 'dart', shape: 'hatch',
    name: 'Dart RS',
    blurb: 'Quick off the line, twitchy',
    color: '#ffd23f', dark: '#a67c00', topSpeed: 400, accel: 440, grip: 3.3, brake: 820,
  },
  {
    id: 'falcon', shape: 'proto',
    name: 'Falcon S',
    blurb: 'Top speed monster, slow to launch',
    color: '#3fa7ff', dark: '#14568f', topSpeed: 470, accel: 290, grip: 4.1, brake: 700,
  },
];

export const PX_TO_KMH = 0.36;

// Menu stat bars, 0-100, from the same numbers the physics uses.
export function carStats(def) {
  return {
    'TOP SPEED': Math.round(((def.topSpeed - 380) / 110) * 100),
    'ACCEL': Math.round(((def.accel - 260) / 200) * 100),
    'GRIP': Math.round(((def.grip - 3.0) / 1.4) * 100),
    'BRAKE': Math.round(((def.brake - 650) / 200) * 100),
  };
}

export function makeCar(def, x, y, angle) {
  return {
    def, x, y, angle, speed: 0,
    sample: 0, lap: 1, progress: 0, finished: false, finishTime: 0,
    offTrack: false, drifting: false, skid: 0,
    lapStart: 0, lastLap: 0, bestLap: 0, lapTimes: [],
    passedMid: false, raceTime: 0,
    driftTime: 0, slipstream: 0, // seconds spent drifting / tucked behind a rival
    nitro: 100, boosting: false, topSpeedMul: 1, // NITRO: 0-100 charge, spent on boost
  };
}

// How fast a car can take the corner ahead: tighter radius, slower entry.
// Radius comes from the heading change over the next stretch of centreline;
// the stretch is short so a single hairpin is not averaged away.
export function cornerTargetSpeed(track, idx, lookAhead = 35) {
  const turn = Math.abs(curvatureAhead(track, idx, lookAhead));
  const radius = (lookAhead * 14) / Math.max(0.08, turn); // ~14 px per sample
  return Math.min(430, 150 + radius * 0.55);
}

// One physics step. input: {up, down, left, right, handbrake, boost}. dt in seconds.
// boost is a NITRO burst: +18% top speed while held, paid from car.nitro.
// A wet (rain) track bites less: steering grip and acceleration both drop a
// little, so the rain race is slower and looser than the dry ones.
export function stepCar(car, input, track, dt) {
  const d = car.def;
  const wet = track.def && track.def.rain ? 0.9 : 1;
  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const speedAbs = Math.abs(car.speed);
  const gripFactor = 1 / (1 + speedAbs / 320);
  const steerRate = d.grip * gripFactor * wet * (car.speed < 0 ? -1 : 1);
  car.angle += steerInput * steerRate * dt * (car.speed >= 0 ? 1 : -1) * (1 - (input.handbrake ? 0.35 : 0));
  if (input.handbrake && speedAbs > 120) {
    car.drifting = true;
    car.speed -= car.speed * 0.9 * dt;
    car.angle += steerInput * 1.1 * dt;
  } else {
    car.drifting = false;
  }
  if (car.drifting) car.driftTime += dt;
  if (input.up) car.speed += d.accel * wet * dt * (car.speed < 0 ? 2.2 : 1);
  if (input.down) {
    if (car.speed > 20) car.speed -= d.brake * dt;
    else car.speed -= d.accel * 0.45 * dt; // reverse
  }
  if (!input.up && !input.down) car.speed -= car.speed * 0.35 * dt; // coast drag
  car.speed -= car.speed * 0.12 * dt; // rolling drag
  // NITRO burst: the caller sets topSpeedMul to 1.18 while boosting, so the
  // cap rises with it; the charge itself is spent by the caller (game/ai).
  const topCap = d.topSpeed * (car.topSpeedMul || 1) * (wet < 1 ? 0.98 : 1);
  if (car.speed > topCap) car.speed = topCap;
  if (car.speed < -140) car.speed = -140;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // Off-track check: distance from centreline beyond the asphalt.
  car.sample = nearestSample(track, car.x, car.y, car.sample);
  const lat = lateralOffset(track, car.sample, car.x, car.y);
  car.offTrack = Math.abs(lat) > TRACK_HALF_WIDTH;
  if (car.offTrack) {
    car.speed -= car.speed * 1.6 * dt; // sand and grass drag hard
    if (speedAbs > 150) car.skid = Math.min(1, car.skid + dt * 3);
  }
  // Skid marks while drifting or sliding sideways at speed.
  const lateralSlip = Math.abs(steerInput) * speedAbs;
  car.skid = (car.drifting || lateralSlip > 900) ? Math.min(1, car.skid + dt * 4) : Math.max(0, car.skid - dt * 2);
  car.progress = track.samples[car.sample].dist;
  car.nitro = Math.max(0, Math.min(100, car.nitro)); // charge is clamped by its users
}

// Lap bookkeeping: call after stepCar. Returns 'lap' | 'finish' | null.
// A lap only counts after the car passed the halfway checkpoint, so cutting
// the start straight cannot farm laps.
export function checkLap(car, track, now) {
  const n = track.samples.length;
  const mid = Math.floor(n / 2);
  if (!car.passedMid) {
    const dMid = Math.abs(car.sample - mid);
    if (dMid < 12) car.passedMid = true;
  }
  if (car.passedMid && car.sample < 10 && car.prevSample !== undefined && car.prevSample > n - 40) {
    const lapTime = now - car.lapStart;
    car.lapTimes.push(lapTime);
    car.lastLap = lapTime;
    if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
    car.passedMid = false;
    car.lapStart = now;
    car.lap += 1;
    if (car.lap > track.laps) {
      car.finished = true;
      car.finishTime = now;
      return 'finish';
    }
    return 'lap';
  }
  car.prevSample = car.sample;
  return null;
}

export function resetCarToTrack(car, track, sampleIdx, lateral) {
  const p = track.samples[sampleIdx];
  const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
  car.x = p.x + nx * lateral;
  car.y = p.y + ny * lateral;
  car.angle = p.angle;
  car.speed = 0;
  car.sample = sampleIdx;
  car.prevSample = sampleIdx;
  car.lap = 1;
  car.progress = p.dist;
  car.passedMid = false;
  car.finished = false;
  car.lapTimes = [];
  car.lastLap = 0;
  car.bestLap = 0;
  car.driftTime = 0;
  car.slipstream = 0;
  car.nitro = 100;
  car.boosting = false;
  car.topSpeedMul = 1;
}
