// Dense race HUD for Coastline GP: the top bar (lap, track, score, medals,
// position, speed), the right panel (nearest rival gaps, next corner callout,
// sector times), the bottom strip (one rule, controls, content volume), the
// race log, the slipstream tag, and the big centre event banner with its
// formula line. Panels sit at the screen edges and stay off the road.
// Also owns formatTime, the race-clock formatter the game uses too.

import { racePosition, gapSeconds } from './ai.js';
import { nextCorner, totalProgress } from './tracks.js';
import { PX_TO_KMH } from './car.js';

export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.--';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

const $ = (id) => document.getElementById(id);
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

export function makeHud() {
  const hud = {
    log: [], // last 3 race-log lines
    stickyUntil: 0, // staged screenshot events hold the banner while set
    event(main, sub, ms = 2200, force = false) {
      // A staged (forced) event holds the banner: live events wait their turn.
      if (this.stickyUntil && performance.now() < this.stickyUntil && !force) return;
      $('message').textContent = main;
      $('subMessage').textContent = sub;
      this.eventUntil = ms ? performance.now() + ms : 0;
      if (force) this.stickyUntil = performance.now() + (ms || 2200);
    },
    clearEventIfExpired(now) {
      if (this.eventUntil && now > this.eventUntil) {
        $('message').textContent = '';
        $('subMessage').textContent = '';
        this.eventUntil = 0;
      }
    },
    logEvent(text) {
      this.log.unshift(text);
      if (this.log.length > 3) this.log.pop();
      $('raceLog').innerHTML = this.log.map((l) => `<div>${l}</div>`).join('');
    },
    update(state, now) {
      const player = state.player, track = state.track;
      const order = racePosition(state.cars);
      const pos = order.indexOf(player) + 1;
      // Top-left: lap, track, score, medals.
      $('lapValue').textContent = Math.min(player.lap, track.laps);
      const trackLabel = state.trackDef.name + (state.trackDef.rain ? ' — RAIN' : '');
      $('trackName').textContent = player.offTrack ? `${trackLabel} — OFF TRACK!` : trackLabel;
      $('scoreValue').textContent = state.score.toLocaleString('en-US');
      $('medalValue').textContent = `${state.champ.medals.length}/12`;
      // LIVE STANDINGS (top-left, under the lap panel): the whole field,
      // every car with its gap to the leader in seconds — LEADER on top,
      // the player row in gold. The rubber-banding keeps the field within
      // a second or two, so the board always reads like a real fight.
      const leader = order[0];
      $('standRows').innerHTML = order.map((car, i) => {
        const gap = i === 0 ? 'LEADER' : `+${gapSeconds(car, leader, track).toFixed(1)}s`;
        const cls = car === player ? ' class="you"' : '';
        const name = car === player ? 'YOU' : car.name.toUpperCase();
        return `<div class="row"${cls}><span>P${i + 1} <i style="background:${car.def.color}"></i>${name}</span><b>${gap}</b></div>`;
      }).join('');
      // PACK BATTLE banner: the top 3 within 1.0 s — a live fight, not a
      // one-off event, so it is its own element under the position panel.
      $('packBanner').style.display = state.packBattle ? 'block' : 'none';
      // Top-centre: position, huge, and the gap to the car ahead.
      $('posValue').textContent = ORDINALS[pos - 1] || `${pos}th`;
      const ahead = pos > 1 ? order[pos - 2] : null;
      $('posGap').textContent = ahead
        ? `${gapSeconds(player, ahead, track).toFixed(1)}s BEHIND ${ahead.name.toUpperCase()}`
        : 'LEADING THE RACE';
      // Top-right: speed, huge, with a bar; race clock and lap times.
      const kmh = Math.round(Math.abs(player.speed) * PX_TO_KMH);
      $('speedValue').textContent = kmh;
      $('speedFill').style.width = `${Math.min(100, (Math.abs(player.speed) / player.def.topSpeed) * 100)}%`;
      // NITRO bar: the charge, and the shout while a burst is live.
      $('nitroFill').style.width = `${Math.round(player.nitro)}%`;
      $('nitroLabel').textContent = player.boosting ? 'NITRO!' : 'NITRO — SHIFT';
      $('nitroLabel').style.color = player.boosting ? '#ff9f1c' : '';
      $('nitroBar').style.boxShadow = player.boosting ? '0 0 10px rgba(255,159,28,.9)' : '';
      $('timeValue').textContent = formatTime(state.raceClock);
      $('bestValue').textContent = formatTime(player.bestLap);
      $('lastValue').textContent = formatTime(player.lastLap);
      // Right panel: nearest rival ahead and behind, in seconds. A
      // finished player has nobody ahead — the raw progress sort would
      // otherwise show a rival still on lap 3 as "ahead" of the winner.
      const total = (c) => totalProgress(c, track);
      const sorted = [...state.cars].sort((a, b) => total(b) - total(a));
      const pi = sorted.indexOf(player);
      const aheadCar = pi > 0 && !player.finished ? sorted[pi - 1] : null;
      const behindCar = pi < sorted.length - 1 ? sorted[pi + 1] : null;
      $('gapAhead').textContent = aheadCar
        ? `${aheadCar.name.toUpperCase()} +${gapSeconds(player, aheadCar, track).toFixed(1)}s`
        : '— CLEAR AIR —';
      $('gapBehind').textContent = behindCar
        ? `${behindCar.name.toUpperCase()} -${gapSeconds(behindCar, player, track).toFixed(1)}s`
        : '— NOBODY BEHIND —';
      // Next corner callout: name, distance, BRAKE! when you are too fast for it.
      const corner = nextCorner(track, player.sample);
      if (corner) {
        const tooFast = Math.abs(player.speed) > corner.targetSpeed + 20;
        $('nextCorner').textContent = corner.name;
        $('cornerDist').textContent = corner.distM < 220 && tooFast
          ? `BRAKE! ${corner.distM}m · ${Math.round(corner.targetSpeed * PX_TO_KMH)} km/h`
          : `${corner.distM}m · ${Math.round(corner.targetSpeed * PX_TO_KMH)} km/h`;
        $('cornerDist').style.color = corner.distM < 220 && tooFast ? '#ff5347' : '#fff';
      }
      // Sector times: this lap's sectors so far, and the best sector set.
      const secs = state.sectorTimes;
      $('sectorRow').innerHTML = ['S1', 'S2', 'S3'].map((name, i) => {
        const t = secs[i];
        const best = state.bestSectors[i];
        const cls = t && best && t <= best ? 'best' : '';
        return `<span class="${cls}">${name} ${t ? formatTime(t) : '--:--.--'}</span>`;
      }).join(' ');
      // Last corner, graded at the apex: name, grade, delta against par,
      // and the clean-corner / pass tallies for the race so far.
      const lc = state.lastCorner;
      $('lastCorner').textContent = lc
        ? `${lc.name} — ${lc.grade} ${lc.delta >= 0 ? '+' : ''}${lc.delta.toFixed(2)}s`
        : '—';
      $('lastCorner').style.color = lc && lc.grade === 'PERFECT' ? '#37d67a' : lc && lc.grade === 'WIDE' ? '#ff5347' : '#ffd23f';
      $('cornerStats').textContent = `CLEAN ${state.cleanCorners}/${state.cornersDone} · PASSES ${state.passes}`;
      // Slipstream tag: on when tucked behind a rival.
      $('slipTag').textContent = 'SLIPSTREAM! +8%';
      $('slipTag').style.visibility = player.slipstream > 1.0 ? 'visible' : 'hidden';
      // Championship badge on the top bar.
      $('champBadge').textContent = state.champ.active
        ? `CHAMPIONSHIP RACE ${Math.min(state.champ.raceIndex + 1, 3)}/3`
        : 'SINGLE RACE';
    },
  };
  return hud;
}
