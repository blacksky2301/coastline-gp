// Championship for Coastline GP: race all 3 tracks in order, 10/6/4/2
// points a race, standings after every race, and 12 medals to chase —
// a race medal per track, a championship medal, a best-lap medal per
// track, three score medals, a clean-race medal and a perfect-corner medal.
// Best laps and medals live in localStorage, so the menu shows your
// record every time you come back.

import { TRACKS } from './tracks.js';

export const CHAMP_POINTS = [10, 6, 4, 2];

export const MEDALS = [
  { id: 'win-sunset', name: 'SUNSET GOLD', desc: 'Win on Sunset Coast Loop' },
  { id: 'win-cliff', name: 'CLIFF GOLD', desc: 'Win on Cliff Hairpins' },
  { id: 'win-lighthouse', name: 'LIGHTHOUSE GOLD', desc: 'Win on Lighthouse Loop' },
  { id: 'champ', name: 'CHAMPION', desc: 'Win the championship' },
  { id: 'best-sunset', name: 'SUNSET LAP', desc: 'Best lap on Sunset Coast Loop' },
  { id: 'best-cliff', name: 'CLIFF LAP', desc: 'Best lap on Cliff Hairpins' },
  { id: 'best-lighthouse', name: 'LIGHTHOUSE LAP', desc: 'Best lap on Lighthouse Loop' },
  { id: 'score-5000', name: '5,000 PTS', desc: 'Score 5,000 points in one race' },
  { id: 'score-10000', name: '10,000 PTS', desc: 'Score 10,000 points in one race' },
  { id: 'score-15000', name: '15,000 PTS', desc: 'Score 15,000 points in one race' },
  { id: 'clean-race', name: 'CLEAN RACE', desc: 'Finish a race never leaving the asphalt' },
  { id: 'corners-5', name: 'CORNER MASTER', desc: '5 perfect corners in one race' },
];

const BEST_KEY = 'coastlineGP.bestLaps.v2';
const MEDAL_KEY = 'coastlineGP.medals.v2';

export function loadBestLaps() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch { return {}; }
}

export function saveBestLap(trackId, ms) {
  const best = loadBestLaps();
  if (!best[trackId] || ms < best[trackId]) {
    best[trackId] = ms;
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* private mode */ }
    return true;
  }
  return false;
}

export function loadMedals() {
  try { return JSON.parse(localStorage.getItem(MEDAL_KEY) || '[]'); } catch { return []; }
}

export function makeChampionship() {
  const champ = {
    active: false,
    raceIndex: 0, // 0..2, one race per track in TRACKS order
    points: { You: 0, Mara: 0, Juno: 0, Kip: 0, Rex: 0, Ivy: 0 },
    medals: loadMedals(),
    raceResults: [], // [{track, order: [names]}]
    start() {
      this.active = true;
      this.raceIndex = 0;
      this.points = { You: 0, Mara: 0, Juno: 0, Kip: 0, Rex: 0, Ivy: 0 };
      this.raceResults = [];
    },
    // After a race: award points by finish order, remember the race.
    recordRace(trackDef, order) {
      order.forEach((car, i) => {
        const name = car.isAI ? car.name : 'You';
        this.points[name] = (this.points[name] || 0) + (CHAMP_POINTS[i] || 0);
      });
      this.raceResults.push({ track: trackDef.name, order: order.map((c) => (c.isAI ? c.name : 'You')) });
      this.raceIndex += 1;
    },
    standings() {
      return Object.entries(this.points)
        .sort((a, b) => b[1] - a[1])
        .map(([name, pts], i) => ({ pos: i + 1, name, pts }));
    },
    get done() { return this.active && this.raceIndex >= TRACKS.length; },
    award(id) {
      if (!this.medals.includes(id)) {
        this.medals.push(id);
        try { localStorage.setItem(MEDAL_KEY, JSON.stringify(this.medals)); } catch { /* private mode */ }
        return true;
      }
      return false;
    },
  };
  return champ;
}
