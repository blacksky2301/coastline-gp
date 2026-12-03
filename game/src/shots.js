// Deterministic screenshot states for Coastline GP, driven by ?shot=.
// The game still renders and plays its own code; these hooks only choose
// the starting state so each screenshot shows the game at its best:
//   ?shot=overtake — cover: mid-race overtake, NITRO firing, live standings
//   ?shot=go       — race start at the green light, 6-car grid, GO! on screen
//   ?shot=drift    — hairpin drift on Sunset Coast, lap 3 (v4: moved off
//   the rainy Cliff Hairpins — v3's rain shot came out dark and muddy,
//   and the rain still runs in real play on Cliff)
//   ?shot=finish   — final lap: P2 on the leader's bumper, PACK BATTLE, FINAL LAP!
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
    game.shotLook = 85;
    game.player.lap = 2;
    game.player.passedMid = true;
    game.player.speed = 380;
    game.player.lastLap = 17480;
    game.player.bestLap = 16930;
    // NITRO mid-burst: charge draining, flame on, the bar telling the story.
    game.player.nitro = 62;
    game.player.boosting = true;
    game.cars.slice(1).forEach((rival, i) => {
      // Mara just passed (6 samples back), Juno the next car up the road,
      // Kip further back, Rex and Ivy closing in — the whole field within
      // ~2 s, all on the same lap, no line crossing involved. v4 pulls
      // the two cars ahead closer in (was +14/+10) so no rival is clipped
      // by the top edge of the frame the way Rex was in v3's cover — and
      // close enough (+4/+8 samples) that they sit below the big centre
      // banner instead of behind it.
      const ahead = [-6, 4, -14, 8, -20][i];
      resetCarToTrack(rival, game.track, (mid + ahead + game.track.samples.length) % game.track.samples.length, i % 2 ? 22 : -22);
      rival.lap = 2;
      rival.passedMid = true;
      rival.speed = 350 + i * 10;
    });
    game.score = 1250;
    game.juice.score = 1250;
    // The corner just taken, graded — the LAST CORNER block reads live.
    game.lastCorner = { name: 'HAIRPIN 7', grade: 'PERFECT', delta: -0.05 };
    game.cleanCorners = 1;
    game.cornersDone = 1;
    game.passes = 1;
    game.syncSector();
    game.syncPos();
    game.hud.logEvent('OVERTAKE — Mara passed (+250)');
    game.hud.logEvent('NITRO fired');
    game.hud.logEvent('PERFECT HAIRPIN 7 -0.05s (+300)');
    game.hud.event('OVERTAKE! +250', 'MARA PASSED · NITRO BOOST · 250 PTS', 60000, true);
  }

  if (shot === 'play' || shot === 'drift') {
    // Player mid-pack, up to speed, rivals in frame.
    const mid = Math.floor(game.track.samples.length * 0.38);
    resetCarToTrack(game.player, game.track, mid, -14);
    // Short look-ahead: the autopilot drives for 1.5 s before the shot,
    // and the default look would let the car drift to a frame edge on
    // this kink. Near-centre framing keeps the car and its skid marks
    // clear of the centre banner and the HUD panels.
    game.shotLook = 20;
    game.player.lap = 2;
    game.player.passedMid = true;
    game.player.speed = shot === 'drift' ? 280 : 360;
    game.player.lastLap = 17480;
    game.player.bestLap = 16930;
    game.cars.slice(1).forEach((rival, i) => {
      // Rivals behind the player here, close enough to read as a pack, so
      // no live overtake can steal the drift banner before the screenshot
      // lands.
      resetCarToTrack(rival, game.track, (mid - 18 - i * 12 + game.track.samples.length) % game.track.samples.length, i % 2 ? 22 : -22);
      rival.lap = 2;
      rival.passedMid = true;
      rival.speed = 350 + i * 10;
    });
    game.syncSector();
    game.syncPos();
  }

  if (shot === 'drift') {
    // Lap 3 through the hairpin, mid-drift: skid marks, dust, DRIFT +180.
    // v4 stages this on Sunset Coast (dry, bright sea light) instead of
    // the rainy Cliff Hairpins — v3's rain frame was the darkest, least
    // readable of the four. Rain still runs in real play on Cliff.
    game.player.lap = 3;
    game.player.drifting = true;
    game.player.skid = 1;
    game.player.nitro = 55;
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
    game.player.lastLap = 17480;
    game.player.bestLap = 16930;
    game.player.drifting = true;
    game.player.skid = 1;
    // Rivals on the same lap as the player (lap 3), just behind on the
    // road — the standings count laps, so a staged lap behind would read
    // as a 20+ s gap for cars that are right there.
    game.cars.slice(1).forEach((rival) => { rival.lap = 3; });
    game.hud.logEvent('DRIFT 3.2s (+180)');
    game.hud.event('DRIFT +180', '3.2s DRIFT · 10 PTS/S', 60000, true);
  }

  if (shot === 'finish') {
    // Final lap: lap 3 on Lighthouse Loop, player P2 right on the leader's
    // bumper, the top 3 inside a second, NITRO charged, FINAL LAP! on
    // screen — the last-lap fight, not the results page.
    const n = game.track.samples.length;
    const mid = Math.floor(n * 0.42);
    resetCarToTrack(game.player, game.track, mid, -14);
    // The autopilot drives through the 1.5 s before the screenshot, and
    // on this stretch the road heads down-screen — a long look-ahead
    // would push the player up behind the centre banner (v4's first
    // take). A short look keeps the player near mid-frame, clear of it.
    game.shotLook = 30;
    game.player.lap = 3;
    game.player.passedMid = true;
    game.player.speed = 380;
    game.player.lastLap = 17480;
    game.player.bestLap = 16930;
    game.player.nitro = 80;
    game.score = 2140;
    game.juice.score = 2140;
    game.cars.slice(1).forEach((rival, i) => {
      // Mara 6 samples ahead (~0.4 s), Juno 8 back, Kip 18 back, Rex 26
      // back, Ivy 34 back — the top 3 inside a second, a PACK BATTLE.
      const ahead = [6, -8, -18, -26, -34][i];
      resetCarToTrack(rival, game.track, (mid + ahead + n) % n, i % 2 ? 22 : -22);
      rival.lap = 3;
      rival.passedMid = true;
      rival.speed = 360 + i * 5;
    });
    game.syncSector();
    game.syncPos();
    game.hud.logEvent('OVERTAKE — Juno passed (+250)');
    game.hud.logEvent('NITRO fired');
    game.hud.event('FINAL LAP!', 'LIGHTHOUSE LOOP · TITLE ON THE LINE', 60000, true);
  }
}
