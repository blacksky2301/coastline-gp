[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/blacksky2301/coastline-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/blacksky2301/coastline-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Coastline GP — Sunset Sprint v3

A top-down 2D sunset racing game for the Make.Fun "Make the best racing game" bounty.

- 3 original tracks, each with its own palette and named corners: Sunset Coast
  Loop (warm sunset, sea + beach + palms), Cliff Hairpins (dusk green, rock
  cliffs, tyre stacks — now run in the rain, with rain streaks, a wet
  reflective road and less grip), Lighthouse Loop (dusk blue, double hairpin
  round a lighthouse in the bay).
- 3 cars with distinct silhouettes and stat bars (Comet GT, Dart RS, Falcon S),
  5 named AI rivals with their own braking styles and bios — Mara (late
  braker), Juno (smooth), Kip (wild), Rex (slipstream hunter), Ivy (clean) —
  on a 6-car grid, plus light rubber-banding so the field stays close all race.
- NITRO (SHIFT): +18% top speed while held, paid from a charge that comes back
  from drifting and slipstreaming; rivals fire it too when they trail you on a
  straight. Blue-orange exhaust flame, NITRO! shout, and a NITRO bar in the HUD.
- Live standings: the whole 6-car field on screen with name, colour and gap to
  the leader in seconds; a PACK BATTLE banner when the top 3 sit within 1.0 s.
- Every named corner is graded at the apex against par time and line —
  PERFECT / GOOD / WIDE with a +/- seconds delta — and the HUD keeps the last
  corner plus the clean-corner and pass tallies for the race.
- 3 laps a race; a championship over all 3 tracks (10/6/4/2 points a race,
  standings, 12 medals, best laps saved in localStorage).
- Dense HUD: lap + track + score + medals, live standings, huge position and
  speed readouts, NITRO bar, rival gaps in seconds, next-corner callout with
  BRAKE! warning, sector times, last-corner grade, race log, slipstream tag,
  and a bottom strip with the one rule.
- Score for what makes a race: overtake +250, drift +10/s, clean sector +150,
  perfect corner +300 — announced as big centre text with a formula line.
  FINAL LAP! banners the last lap; slipstream pays +8% top speed.
- Feel: camera zoomed in on the cars with a speed-based zoom-out kick, speed
  lines, camera shake on contact, skid marks, dust, countdown 3-2-1-GO,
  confetti + fanfare at the finish.
- Keyboard (arrows/WASD, Space handbrake, Shift nitro, P pause, R restart, C
  championship, M mute) and mouse (menu buttons). Chequered start/finish line,
  start gantry, corner names painted on the asphalt, minimap.
- All art is drawn in code on canvas; all sound is synthesised with WebAudio.
  No network requests, no external files: `game/index.html` plays offline.

Play locally: `node serve.ts`, then open http://localhost:8080.

Screenshots: `screenshots/` — 1 cover overtake with NITRO firing and live
standings, 2 green-light start on the 6-car grid, 3 rain hairpin drift, 4 final
lap (FINAL LAP! + PACK BATTLE). Each is a real render of the game's own code,
taken with Playwright (`../shoot.js`); deterministic states via
`?shot=overtake|go|drift|finish&seed=1|2|3`.
