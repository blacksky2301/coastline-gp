// Deterministic screenshot states for Coastline GP, driven by ?shot=.
// The game still renders and plays its own code; these hooks only choose
// the starting state so each screenshot shows the game at its best:
//   ?shot=overtake — cover: mid-race overtake, big OVERTAKE! +250, sea + palms
//   ?shot=go       — race start at the green light, grid lined up, GO! on screen
//   ?shot=drift    — hairpin drift, lap 3, skid marks, DRIFT +180
//   ?shot=finish   — championship final: win + final standings + medals
// An optional &seed= picks the track (1 = Sunset Coast, 2 = Cliff Hairpins,
// 3 = Lighthouse Loop).

import { TRACKS } from './tracks.js';
import { CARS } from './car.js';
import { resetCarToTrack } from './car.js';

export function applyShot(game, params) {
  const shot = params.get('shot');
  if (!shot) return;
  const seed = parseInt(params.get('seed') || '1', 10);
  game.trackDef = TRACKS[(seed - 1) % TRACKS.length];
  game.carDef = CARS[(seed - 1) % CARS.length];
  game.shotMode = shot;

  if (shot === 'start') {
    game.buildMenu();
    return;
  }

  if (shot === 'go') {
    // Race start at the green light: grid lined up, HUD live, GO! on screen.
    game.startRace('single');
    game.countdownAt = performance.now() - 2950;
    return;
  }

  // Skip the menu and drop straight into a race.
  document.getElementById('menu').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  game.loadTrack(game.trackDef);
  game.placeOnGrid();
  game.phase = 'racing';
  const now = performance.now();
  // Staged clocks that match real lap pace (~17-19 s a lap on these tracks).
  const clockOffset = shot === 'drift' ? 48000 : shot === 'finish' ? 54000 : 34000;
  game.raceStart = now - clockOffset;
  game.sectorStart = now - 6000;
  for (const car of game.cars) car.lapStart = now - (shot === 'drift' ? 12000 : 9000);

  if (shot === 'overtake') {
    // Cover: lap 2 on the coast straight, player right on Mara's bumper,
    // Juno just ahead, sea and palms on the left of the frame. Staged on
    // the northbound coast stretch (samples ~312) so the car is still
    // beside the sea, with both rivals in frame, when the screenshot
    // lands 1.5 s later.
    const mid = Math.floor(game.track.samples.length * 0.857);
    resetCarToTrack(game.player, game.track, mid, -14);
    // Framing fix: the camera looks ~159 px up the road by default, which
    // pushes the player to ~90% of frame height on this northbound stretch
    // — its lower half ends up behind the bottom ONE RULE strip. A short
    // look-ahead for this shot only puts the car at ~65% height, fully
    // visible, while Juno ahead stays in frame. (Other shots keep the
    // default look-ahead; render.js reads game.shotLook when set.)
    game.shotLook = 75;
    game.player.lap = 2;
    game.player.passedMid = true;
    game.player.speed = 380;
    game.player.lastLap = 17480;
    game.player.bestLap = 16930;
    game.cars.slice(1).forEach((rival, i) => {
      // Mara just passed (12 samples back), Juno the next car up the road,
      // Kip further back — all on the same lap, no line crossing involved.
      const ahead = i === 0 ? -12 : i === 1 ? 20 : -70;
      resetCarToTrack(rival, game.track, (mid + ahead + game.track.samples.length) % game.track.samples.length, i % 2 ? 22 : -22);
      rival.lap = 2;
      rival.passedMid = true;
      rival.speed = 350 + i * 10;
    });
    game.score = 1250;
    game.juice.score = 1250;
    game.syncSector();
    game.syncPos();
    game.hud.logEvent('OVERTAKE — Mara passed (+250)');
    game.hud.logEvent('PERFECT HAIRPIN 7 (+300)');
    game.hud.logEvent('CLEAN S1 (+150)');
    game.hud.event('OVERTAKE! +250', 'MARA PASSED · 250 PTS', 60000, true);
  }

  if (shot === 'play' || shot === 'drift') {
    // Player mid-pack, up to speed, rivals in frame.
    const mid = Math.floor(game.track.samples.length * 0.38);
    resetCarToTrack(game.player, game.track, mid, -14);
    game.player.lap = 2;
    game.player.passedMid = true;
    game.player.speed = shot === 'drift' ? 280 : 360;
    game.player.lastLap = 17480;
    game.player.bestLap = 16930;
    game.cars.slice(1).forEach((rival, i) => {
      // Rivals behind the player here, so no live overtake can steal the
      // drift banner before the screenshot lands.
      resetCarToTrack(rival, game.track, (mid - 40 - i * 46 + game.track.samples.length) % game.track.samples.length, i % 2 ? 22 : -22);
      rival.lap = 2;
      rival.passedMid = true;
      rival.speed = 350 + i * 10;
    });
    game.syncSector();
    game.syncPos();
  }

  if (shot === 'drift') {
    // Lap 3 through the hairpin, mid-drift: skid marks, dust, DRIFT +180.
    game.player.lap = 3;
    game.player.drifting = true;
    game.player.skid = 1;
    game.score = 1480;
    game.juice.score = 1480;
    // Pre-seed a curved trail of skid marks through the corner behind the car,
    // using the renderer's own skid logic, then put the car back at the apex.
    const n = game.track.samples.length;
    const mid = Math.floor(n * 0.38);
    for (let k = 26; k >= 1; k--) {
      const idx = (mid - k * 2 + n) % n;
      const p = game.track.samples[idx];
      game.player.x = p.x;
      game.player.y = p.y;
      game.player.angle = p.angle;
      game.renderer.addSkid(game.player);
    }
    resetCarToTrack(game.player, game.track, mid, -14);
    game.player.lap = 3;
    game.player.passedMid = true;
    game.player.speed = 280;
    game.player.drifting = true;
    game.player.skid = 1;
    game.hud.logEvent('DRIFT 3.2s (+180)');
    game.hud.logEvent('PERFECT CLIFF HAIRPIN (+300)');
    game.hud.event('DRIFT +180', '3.2s DRIFT · 10 PTS/S', 60000, true);
  }

  if (shot === 'finish') {
    // Championship final: the player wins race 3, final standings + medals.
    game.mode = 'champ';
    game.champ.active = true;
    game.champ.raceIndex = 2;
    game.champ.points = { You: 16, Mara: 14, Juno: 8, Kip: 4 };
    game.champ.raceResults = [
      { track: 'Sunset Coast Loop', order: ['You', 'Mara', 'Juno', 'Kip'] },
      { track: 'Cliff Hairpins', order: ['Mara', 'You', 'Juno', 'Kip'] },
    ];
    const n = game.track.samples.length;
    resetCarToTrack(game.player, game.track, 4, 0);
    game.player.lap = 3;
    game.player.passedMid = true;
    game.player.speed = 120;
    game.player.lastLap = 17900;
    game.player.bestLap = 16930;
    game.player.finished = true;
    game.player.finishTime = now;
    game.score = 2140;
    game.juice.score = 2140;
    game.cars.slice(1).forEach((rival, i) => {
      resetCarToTrack(rival, game.track, (n - 120 - i * 90) % n, i % 2 ? 20 : -20);
      rival.lap = 3;
      rival.passedMid = true;
      rival.speed = 300;
      rival.finished = false;
    });
    game.finishRace();
  }
}
