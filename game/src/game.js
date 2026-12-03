// Race state machine for Coastline GP: menu, countdown, racing, paused,
// finished. Owns lap timing, positions, sectors, the score, the
// championship, and the HUD — the renderer only draws what this decides.

import { buildTrack, TRACKS, lateralOffset, nextCorner, totalProgress } from './tracks.js';
import { CARS, makeCar, stepCar, checkLap, resetCarToTrack, PX_TO_KMH, cornerTargetSpeed, carStats } from './car.js';
import { AI_DEFS, makeRivals, stepRival, racePosition, gapSeconds } from './ai.js';
import { makeRenderer } from './render.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';
import { makeHud, formatTime } from './hud.js';
import { makeJuice } from './juice.js';
import { makeChampionship, loadBestLaps, saveBestLap, CHAMP_POINTS } from './championship.js';
import { buildScenery } from './scenery.js';

const $ = (id) => document.getElementById(id);
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeGame() {
  const canvas = $('game');
  const renderer = makeRenderer(canvas);
  const audio = makeAudio();
  const input = makeInput();
  const hud = makeHud();
  const champ = makeChampionship();
  const game = {
    phase: 'menu', // menu | countdown | racing | paused | finished
    trackDef: TRACKS[0], carDef: CARS[0],
    track: null, scenery: null, player: null, cars: [],
    raceStart: 0, raceClock: 0, countdownAt: 0, countdownStep: -1,
    results: null,
    shotMode: null, autoPilot: false,
    score: 0, timeSec: 0, zoom: 2.12, shake: 0,
    mode: 'single', // single | champ
    sectorIndex: 0, sectorStart: 0, sectorClean: true,
    sectorTimes: [0, 0, 0], bestSectors: [0, 0, 0],
    prevPos: 6, offTrackEver: false, cornerDone: new Set(), bumpAt: 0,
    // Corner grading (v3): entry clock per named corner, last graded corner,
    // and the clean-corner / pass tallies (v4 logs grades in the race log).
    cornerEntries: new Map(), lastCorner: null, cleanCorners: 0, cornersDone: 0,
    passes: 0, wasBoosting: false, packBattle: false, packLogged: false, lastNitroAt: 0,
    pendingPass: null, // a gained place, confirmed only once the car behind is 0.25 s back
    hud, champ,
    init() {
      this.renderer = renderer;
      renderer.resize();
      window.addEventListener('resize', () => renderer.resize());
      input.attach();
      this.juice = makeJuice({
        onEvent: (m, s) => hud.event(m, s),
        onLog: (t) => hud.logEvent(t),
        onScore: (s) => { this.score = s; },
      });
      this.autoPilot = new URLSearchParams(window.location.search).has('auto');
      this.buildMenu();
      this.bindMenu();
      this.bindResults();
      input.onKeyDown = (k) => this.onKey(k);
      requestAnimationFrame((t) => this.loop(t));
    },
    buildMenu() {
      const trackRow = $('trackRow');
      trackRow.innerHTML = '';
      TRACKS.forEach((t, i) => {
        const b = document.createElement('button');
        b.className = 'pick' + (i === 0 ? ' sel' : '');
        b.innerHTML = `<canvas class="trackShape" width="170" height="96"></canvas><b>${t.name}</b><small>${t.blurb} &middot; ${t.laps} laps</small>`;
        b.addEventListener('click', () => {
          audio.ensure();
          this.trackDef = t;
          trackRow.querySelectorAll('.pick').forEach((el) => el.classList.remove('sel'));
          b.classList.add('sel');
          this.loadTrack(t);
          this.placeOnGrid();
        });
        trackRow.appendChild(b);
        // Draw the track's shape on the button so it reads at a glance.
        const cv = b.querySelector('canvas');
        const c = cv.getContext('2d');
        const pts = t.points;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
        const sc = Math.min(150 / (maxX - minX), 76 / (maxY - minY));
        const ox = 10 - minX * sc, oy = 10 - minY * sc;
        c.strokeStyle = '#e8e8e8'; c.lineWidth = 5; c.lineJoin = 'round';
        c.beginPath();
        pts.forEach((p, j) => j === 0 ? c.moveTo(p[0] * sc + ox, p[1] * sc + oy) : c.lineTo(p[0] * sc + ox, p[1] * sc + oy));
        c.closePath(); c.stroke();
        c.fillStyle = '#ffd23f';
        c.beginPath(); c.arc(pts[0][0] * sc + ox, pts[0][1] * sc + oy, 4, 0, Math.PI * 2); c.fill();
      });
      const carRow = $('carRow');
      carRow.innerHTML = '';
      CARS.forEach((c, i) => {
        const b = document.createElement('button');
        b.className = 'pick' + (i === 0 ? ' sel' : '');
        const stats = carStats(c);
        const bars = Object.entries(stats).map(([k, v]) =>
          `<div class="stat"><span>${k}</span><div class="bar"><div style="width:${v}%"></div></div></div>`).join('');
        b.innerHTML = `<b style="color:${c.color}">&#9679; ${c.name}</b><small>${c.blurb}</small>${bars}`;
        b.addEventListener('click', () => {
          audio.ensure();
          this.carDef = c;
          carRow.querySelectorAll('.pick').forEach((el) => el.classList.remove('sel'));
          b.classList.add('sel');
        });
        carRow.appendChild(b);
      });
      // Rival bios: who you are racing, in one line each.
      $('rivalRow').innerHTML = AI_DEFS.map((r) =>
        `<span class="rival"><i style="background:${r.color}"></i><b>${r.name}</b> — ${r.bio}</span>`).join('');
      // Best laps on record, and the medal chase.
      const best = loadBestLaps();
      $('bestTimes').innerHTML = TRACKS.map((t) =>
        `<div><b>${t.name}</b><span>${best[t.id] ? formatTime(best[t.id]) : '— no lap yet —'}</span></div>`).join('');
      $('medalsLine').textContent = `MEDALS ${champ.medals.length}/12 · CHAMPIONSHIP 3 RACES · 10/6/4/2 PTS A RACE`;
      // Show the track behind the menu so the first screenshot reads as racing.
      this.loadTrack(this.trackDef);
      this.placeOnGrid();
    },
    bindMenu() {
      $('startBtn').addEventListener('click', () => { audio.ensure(); this.startRace('single'); });
      $('champBtn').addEventListener('click', () => { audio.ensure(); this.startChampionship(); });
    },
    bindResults() {
      $('againBtn').addEventListener('click', () => this.backToMenu());
      $('nextRaceBtn').addEventListener('click', () => this.nextRace());
    },
    loadTrack(def) {
      this.track = buildTrack(def);
      this.scenery = buildScenery(this.track);
    },
    placeOnGrid() {
      const startSample = 0;
      this.player = makeCar(this.carDef, 0, 0, 0);
      this.player.name = 'You';
      resetCarToTrack(this.player, this.track, startSample, -26);
      this.cars = [this.player, ...makeRivals(this.track, startSample)];
      // Stagger the grid: rivals ahead, player last, like a real start.
      // Offsets are in samples (~14 px each), so the whole grid fits within
      // a few car lengths of the line instead of sprawling down the track.
      const grid = [...this.cars.slice(1), this.player];
      grid.forEach((car, i) => {
        const back = (startSample - 3 - i * 5 + this.track.samples.length) % this.track.samples.length;
        const lateral = i % 2 === 0 ? -28 : 28;
        resetCarToTrack(car, this.track, back, lateral);
      });
      this.player.lapStart = 0;
    },
    // Sectors start from wherever the player actually is (the grid sits
    // just behind the line, in sector 3 of the lap that has not begun).
    syncSector() {
      this.sectorIndex = Math.min(2, Math.floor(this.player.sample / (this.track.samples.length / 3)));
      this.sectorStart = performance.now();
    },
    // Position baseline from the real order, so a staged mid-race state
    // does not fire a phantom overtake on its first frame.
    syncPos() {
      this.prevPos = racePosition(this.cars, this.track).indexOf(this.player) + 1;
    },
    // Corner grading: the clock starts when the player enters a named
    // corner's zone (60 m out) and stops at the apex. Par is the zone's
    // 30 m at the corner's target speed; the delta is real time, in
    // seconds, against that par. PERFECT is on the line and at par or
    // better, GOOD is close and clean, anything else is WIDE.
    gradeCorner(corner, now) {
      const key = `${this.player.lap}:${corner.name}`;
      const entry = this.cornerEntries.get(key);
      const lat = Math.abs(lateralOffset(this.track, this.player.sample, this.player.x, this.player.y));
      const par = 30 / Math.max(10, corner.targetSpeed * 0.25);
      const actual = entry ? (now - entry.t0) / 1000 : par;
      const delta = actual - par;
      const grade = !this.player.offTrack && lat < 26 && delta <= 0.05 ? 'PERFECT'
        : !this.player.offTrack && lat < 45 && delta <= 0.30 ? 'GOOD' : 'WIDE';
      this.cornersDone += 1;
      if (grade !== 'WIDE') this.cleanCorners += 1;
      this.lastCorner = { name: corner.name, grade, delta };
      return grade;
    },
    startChampionship() {
      champ.start();
      this.mode = 'champ';
      this.trackDef = TRACKS[0];
      this.startRace('champ');
    },
    nextRace() {
      this.trackDef = TRACKS[champ.raceIndex];
      this.startRace('champ');
    },
    startRace(mode) {
      this.mode = mode || this.mode;
      this.loadTrack(this.trackDef);
      this.placeOnGrid();
      $('menu').classList.add('hidden');
      $('results').style.display = 'none';
      $('hud').classList.remove('hidden');
      $('trackName').textContent = this.trackDef.name;
      this.phase = 'countdown';
      this.countdownAt = performance.now();
      this.countdownStep = -1;
      this.raceClock = 0;
      this.results = null;
      this.score = 0;
      this.juice.score = 0;
      this.juice.perfectCorners = 0;
      this.juice.confetti = [];
      this.syncSector();
      this.sectorTimes = [0, 0, 0];
      this.bestSectors = [0, 0, 0];
      this.sectorClean = true;
      this.offTrackEver = false;
      this.cornerDone = new Set();
      this.cornerEntries = new Map();
      this.lastCorner = null;
      this.cleanCorners = 0;
      this.cornersDone = 0;
      this.passes = 0;
      this.pendingPass = null;
      this.wasBoosting = false;
      this.packBattle = false;
      this.packLogged = false;
      this.lastNitroAt = 0;
      this.prevPos = 6;
      hud.log = [];
      $('raceLog').innerHTML = '';
      hud.event('GET READY', this.mode === 'champ' ? `CHAMPIONSHIP RACE ${champ.raceIndex + 1}/3 — ${this.trackDef.name}` : this.trackDef.name);
      audio.ensure();
      $('status').textContent = `Race started on ${this.trackDef.name}, ${this.trackDef.laps} laps.`;
    },
    backToMenu() {
      this.phase = 'menu';
      $('results').style.display = 'none';
      $('hud').classList.add('hidden');
      $('menu').classList.remove('hidden');
      this.buildMenu();
    },
    onKey(k) {
      if (k === 'm') { audio.ensure(); audio.toggleMute(); return; }
      if (this.phase === 'menu' && (k === 'enter' || k === ' ')) { audio.ensure(); this.startRace('single'); return; }
      if (this.phase === 'menu' && k === 'c') { audio.ensure(); this.startChampionship(); return; }
      if (this.phase === 'finished' && k === 'n' && this.mode === 'champ' && !champ.done) { this.nextRace(); return; }
      if (this.phase === 'finished' && k === 'r') { this.backToMenu(); return; }
      if (this.phase === 'racing' && k === 'r') { this.startRace(this.mode); return; }
      if ((this.phase === 'racing' || this.phase === 'paused') && k === 'p') {
        this.phase = this.phase === 'racing' ? 'paused' : 'racing';
        hud.event(this.phase === 'paused' ? 'PAUSED' : '', this.phase === 'paused' ? 'Press P to resume' : '');
      }
    },
    updateCountdown(now) {
      const elapsed = (now - this.countdownAt) / 1000;
      const step = Math.floor(elapsed);
      if (step !== this.countdownStep) {
        this.countdownStep = step;
        if (step < 3) {
          hud.event(String(3 - step), '');
          audio.countdown(false);
        } else {
          hud.event('GO!', '', 1800, true); // holds the banner through the first-corner scramble
          audio.countdown(true);
          this.phase = 'racing';
          this.raceStart = now;
          this.sectorStart = now;
          for (const car of this.cars) car.lapStart = now;
        }
      }
    },
    update(dt, now) {
      if (this.phase === 'countdown') { this.updateCountdown(now); hud.update(this, now); return; }
      if (this.phase !== 'racing') return;
      this.raceClock = now - this.raceStart;
      const player = this.player, track = this.track;
      // Slipstream: tucked within 90 px behind a rival, on the same line.
      const ahead = this.nearestRivalAhead();
      const slipActive = !!ahead && ahead.dist < 90 && Math.abs(ahead.lat) < 42;
      // Player input (or autopilot in screenshot / test mode).
      const pInput = this.shotMode || this.autoPilot
        ? this.autoInput(player, now)
        : input;
      // NITRO (SHIFT): +18% top speed while held, paid from the charge at
      // ~30/s. The charge comes back from drifting (+14/s) and slipstream
      // (+20/s) — drive hard to earn the next burst.
      const wantBoost = !!pInput.boost && player.nitro > 0 && player.speed > 60;
      player.boosting = wantBoost;
      if (wantBoost) {
        player.nitro -= 30 * dt;
        player.topSpeedMul = 1.18;
        // The NITRO! shout and log line are throttled: a burst that
        // flickers on and off at the speed threshold must not spam the log.
        if (!this.wasBoosting) {
          if (now - this.lastNitroAt > 5000) { this.juice.noteNitro(); this.lastNitroAt = now; }
          audio.boost();
        }
      } else {
        player.topSpeedMul = 1;
        if (player.drifting) player.nitro = Math.min(100, player.nitro + 14 * dt);
        if (slipActive) player.nitro = Math.min(100, player.nitro + 20 * dt);
      }
      this.wasBoosting = wantBoost;
      stepCar(player, pInput, track, dt);
      // Slipstream: +8% top speed while tucked behind a rival (not while
      // boosting — the burst already pays more than the tow).
      if (slipActive && !wantBoost) player.speed = Math.min(player.def.topSpeed * 1.08, player.speed + 28 * dt);
      if (player.offTrack) { this.sectorClean = false; this.offTrackEver = true; }
      // Sectors: three per lap, timed, clean ones pay points.
      const n = track.samples.length;
      const sector = Math.min(2, Math.floor(player.sample / (n / 3)));
      if (sector !== this.sectorIndex) {
        const wrapped = sector < this.sectorIndex;
        if (wrapped && !player.passedMid) {
          // Grid to start line: the lap has not begun, so this is not a
          // real sector — reset silently instead of awarding points.
          this.sectorIndex = sector;
          this.sectorStart = now;
          this.sectorClean = true;
        } else {
          const t = now - this.sectorStart;
          this.sectorTimes[this.sectorIndex] = t;
          if (!this.bestSectors[this.sectorIndex] || t < this.bestSectors[this.sectorIndex]) this.bestSectors[this.sectorIndex] = t;
          this.juice.noteSector(this.sectorClean, `S${this.sectorIndex + 1}`);
          this.sectorIndex = sector;
          this.sectorStart = now;
          this.sectorClean = true;
        }
      }
      // Corner grading: entering a named corner's zone starts the clock;
      // the apex grades it against par time and line. PERFECT still pays
      // +300; every grade is logged with its delta against par, so the
      // race log — not a separate panel — carries the corner story.
      const corner = nextCorner(track, player.sample);
      if (corner) {
        const key = `${player.lap}:${corner.name}`;
        if (corner.distM <= 60 && !this.cornerEntries.has(key)) {
          this.cornerEntries.set(key, { t0: now });
        }
        if (corner.distM < 30 && !this.cornerDone.has(key)) {
          this.cornerDone.add(key);
          const grade = this.gradeCorner(corner, now);
          const delta = `${this.lastCorner.delta >= 0 ? '+' : ''}${this.lastCorner.delta.toFixed(2)}s`;
          if (grade === 'PERFECT') this.juice.notePerfectCorner(corner.name, delta);
          else hud.logEvent(`${corner.name} ${grade} ${delta}`);
        }
      }
      const ev = checkLap(player, track, now);
      if (ev === 'lap') {
        audio.lapJingle();
        const left = track.laps - player.lap + 1;
        hud.event(left === 1 ? 'FINAL LAP!' : `LAP ${player.lap}`, `Lap time ${formatTime(player.lastLap)}`, 1800);
        this.sectorIndex = 0;
        this.sectorTimes = [0, 0, 0];
        this.sectorStart = now;
        this.sectorClean = true;
      }
      if (ev === 'finish') { this.finishRace(); return; }
      // Rivals, with rubber-banding against the player's progress.
      for (const car of this.cars) {
        if (car === player || car.finished) continue;
        const gap = totalProgress(car, track) - totalProgress(player, track);
        stepRival(car, track, dt, now / 1000, gap);
        if (checkLap(car, track, now) === 'finish') car.finished = true;
      }
      // Contact: cars that touch get pushed apart and the camera shakes.
      for (const car of this.cars) {
        if (car === player) continue;
        const d = Math.hypot(car.x - player.x, car.y - player.y);
        if (d < 36 && d > 0.01 && now - this.bumpAt > 500) {
          this.bumpAt = now;
          const push = (36 - d) / 2;
          const ux = (player.x - car.x) / d, uy = (player.y - car.y) / d;
          player.x += ux * push; player.y += uy * push;
          car.x -= ux * push; car.y -= uy * push;
          player.speed *= 0.92;
          this.juice.addShake(7);
          hud.logEvent(`CONTACT — ${car.name} rubbed you`);
        }
      }
      // Overtake: the player gained a place. Not in the first 5 s of a
      // race: the start scramble (contact shoves, grid bunching) flips
      // positions that are not real overtakes yet. And a gained place only
      // counts once the car behind is 0.25 s back — side-by-side flicker
      // through a corner is not a pass, however often it flips.
      const order = racePosition(this.cars, this.track);
      const pos = order.indexOf(player) + 1;
      if (pos < this.prevPos && this.raceClock > 5000 && !this.pendingPass) {
        this.pendingPass = { pos };
      }
      if (this.pendingPass) {
        const behind = order[this.pendingPass.pos]; // the car now directly behind
        if (pos > this.pendingPass.pos) this.pendingPass = null; // lost it again
        else if (behind && gapSeconds(behind, player, track) > 0.25) {
          this.passes += 1;
          this.juice.noteOvertake(behind.name);
          this.pendingPass = null;
        }
      }
      this.prevPos = pos;
      // PACK BATTLE: the top 3 within 1.0 s of each other. v3 showed it
      // as a third yellow banner competing with the event text; v4 logs
      // it once per fight (rising edge) and lets the standings tell it.
      const top3 = order.slice(0, 3);
      const wasPack = this.packBattle;
      this.packBattle = top3.length === 3 && this.raceClock > 8000 &&
        gapSeconds(top3[2], top3[0], track) <= 1.0;
      if (this.packBattle && !wasPack && !this.packLogged) {
        this.packLogged = true;
        hud.logEvent('PACK BATTLE — TOP 3 WITHIN 1.0s');
      }
      // Engine + skid audio follow the player.
      audio.setEngine(Math.min(1, Math.abs(player.speed) / player.def.topSpeed), true);
      audio.setSkid(player.skid);
      this.juice.update(dt, player, slipActive);
      hud.update(this, now);
      hud.clearEventIfExpired(now);
    },
    nearestRivalAhead() {
      // Nearest rival ahead on the track, by progress, with lateral gap.
      const track = this.track, player = this.player;
      let best = null, bestD = Infinity;
      for (const car of this.cars) {
        if (car === player) continue;
        const d = totalProgress(car, track) - totalProgress(player, track);
        if (d > 0 && d < bestD) {
          bestD = d;
          best = { car, dist: d, lat: lateralOffset(track, player.sample, car.x, car.y) - lateralOffset(track, player.sample, player.x, player.y) };
        }
      }
      return best;
    },
    // Autopilot for deterministic screenshots and tests: drives the racing
    // line, correcting back toward it so it never chords across a corner.
    autoInput(car, now) {
      const look = 18;
      const targetIdx = (car.sample + look) % this.track.samples.length;
      const p = this.track.samples[targetIdx];
      const lat = lateralOffset(this.track, car.sample, car.x, car.y);
      const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      const tx = p.x + nx * (-lat * 0.7), ty = p.y + ny * (-lat * 0.7);
      const want = Math.atan2(ty - car.y, tx - car.x);
      let diff = want - car.angle;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      const target = cornerTargetSpeed(this.track, car.sample, 40);
      const tooFast = Math.abs(car.speed) > target;
      // In the drift shot, stand on the handbrake through the tight corners.
      const handbrake = this.shotMode === 'drift' && tooFast && target < 300;
      // In the overtake and final-lap shots, fire NITRO down the straight
      // so the cover shows the boost flame and a draining NITRO bar.
      const boost = (this.shotMode === 'overtake' || this.shotMode === 'finish') && car.nitro > 5 && !tooFast;
      return { up: !tooFast, down: tooFast && !handbrake, left: diff < -0.04, right: diff > 0.04, handbrake, boost };
    },
    finishRace() {
      this.phase = 'finished';
      audio.finishFanfare();
      audio.setEngine(0, false);
      audio.setSkid(0);
      this.raceClock = this.player.finishTime - this.raceStart;
      const order = racePosition(this.cars, this.track);
      const pos = order.indexOf(this.player) + 1;
      this.results = { order, pos };
      this.juice.spawnConfetti(1280);
      // Medals and records.
      const earned = [];
      const trackId = this.trackDef.id;
      if (pos === 1 && champ.award(`win-${trackId}`)) earned.push(`WIN ON ${this.trackDef.name.toUpperCase()}`);
      if (this.player.bestLap && saveBestLap(trackId, this.player.bestLap) && champ.award(`best-${trackId}`)) {
        earned.push(`BEST LAP ON ${this.trackDef.name.toUpperCase()}`);
      }
      if (this.score >= 5000 && champ.award('score-5000')) earned.push('5,000 PTS');
      if (this.score >= 10000 && champ.award('score-10000')) earned.push('10,000 PTS');
      if (this.score >= 15000 && champ.award('score-15000')) earned.push('15,000 PTS');
      if (!this.offTrackEver && champ.award('clean-race')) earned.push('CLEAN RACE');
      if (this.juice.perfectCorners >= 5 && champ.award('corners-5')) earned.push('CORNER MASTER');
      // Championship bookkeeping.
      if (this.mode === 'champ') {
        champ.recordRace(this.trackDef, order);
        if (champ.done && champ.standings()[0].name === 'You' && champ.award('champ')) earned.push('CHAMPION');
      }
      hud.update(this, this.player.finishTime);
      $('resultsTitle').textContent = this.mode === 'champ' && champ.done
        ? (champ.standings()[0].name === 'You' ? 'CHAMPION!' : 'CHAMPIONSHIP OVER')
        : pos === 1 ? 'YOU WIN!' : `FINISH — ${ORDINALS[pos - 1] || pos + 'th'}`;
      $('resultsSub').textContent = `${this.trackDef.name} · ${this.trackDef.laps} laps · Total ${formatTime(this.player.finishTime - this.raceStart)} · Best lap ${formatTime(this.player.bestLap)} · Score ${this.score.toLocaleString('en-US')}`;
      const rows = order.map((car, i) => {
        const model = car.isAI ? car.def.model : car.def.name;
        const name = car === this.player ? `You (${model})` : `${car.name} (${model})`;
        const t = car.finished ? formatTime(car.finishTime - this.raceStart) : `Lap ${Math.min(car.lap, this.track.laps)}/${this.track.laps}`;
        const pts = this.mode === 'champ' ? ` · +${CHAMP_POINTS[i] || 0} pts` : '';
        return `<tr><td>${ORDINALS[i]}</td><td>${name}</td><td>${t}${pts}</td></tr>`;
      }).join('');
      $('resultsTable').innerHTML = rows;
      // Championship standings, when this race is part of one.
      if (this.mode === 'champ') {
        $('standingsWrap').style.display = 'block';
        $('standingsTable').innerHTML = champ.standings().map((s) =>
          `<tr><td>${s.pos}</td><td>${s.name}</td><td>${s.pts} pts</td></tr>`).join('');
        $('standingsTitle').textContent = champ.done ? 'FINAL CHAMPIONSHIP STANDINGS' : 'CHAMPIONSHIP STANDINGS';
      } else {
        $('standingsWrap').style.display = 'none';
      }
      $('medalsEarned').textContent = earned.length ? `MEDALS EARNED: ${earned.join(' · ')}` : '';
      $('nextRaceBtn').style.display = (this.mode === 'champ' && !champ.done) ? 'inline-block' : 'none';
      if (this.mode === 'champ' && !champ.done) {
        $('nextRaceBtn').textContent = `NEXT RACE — ${TRACKS[champ.raceIndex].name} (N)`;
      }
      $('results').style.display = 'flex';
      $('status').textContent = `Finished ${ORDINALS[pos - 1]}. Total time ${formatTime(this.player.finishTime - this.raceStart)}.`;
    },
    loop(t) {
      const dt = Math.min(0.033, (t - (this.lastT || t)) / 1000 || 0.016);
      this.lastT = t;
      this.timeSec += dt;
      if (this.phase !== 'menu' && this.phase !== 'paused') this.update(dt, t);
      if (this.phase === 'paused') hud.event('PAUSED', 'Press P to resume');
      this.shake = this.juice ? this.juice.shakeAmp : 0;
      renderer.draw(this, dt);
      requestAnimationFrame((nt) => this.loop(nt));
    },
  };
  return game;
}
