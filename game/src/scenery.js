// Trackside scenery for Coastline GP: the world beside the road that makes
// the coast read in one screenshot — palm trees with long sunset shadows,
// tyre stacks guarding the corners, billboards, a grandstand full of crowd
// dots, boats in the sea, rock cliffs on the hairpins, and the lighthouse
// itself, standing in the bay with a rotating beam.

import { TRACK_HALF_WIDTH, lateralOffset } from './tracks.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Scatter scenery for a track: deterministic per track id, so the same
// track always looks the same. Returns the object lists render.js draws.
export function buildScenery(track) {
  const def = track.def;
  const rng = mulberry32(def.id.length * 7919 + 13);
  const s = track.samples;
  const scenery = {
    palms: [], bushes: [], tyres: [], billboards: [], grandstands: [],
    boats: [], cliffs: [], buoys: [], lighthouse: null,
  };
  const nearRoad = (x, y, margin) => {
    for (let i = 0; i < s.length; i += 6) {
      if (Math.hypot(s[i].x - x, s[i].y - y) < margin) return true;
    }
    return false;
  };
  const inSea = (x, y) => def.sea.some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
  // Palms and bushes across the infield and the coast.
  for (let i = 0; i < 130; i++) {
    const x = rng() * 2500, y = rng() * 1750;
    if (inSea(x, y) || nearRoad(x, y, 150)) continue;
    if (rng() < 0.55) scenery.palms.push({ x, y, s: 0.8 + rng() * 0.5, rot: rng() * Math.PI * 2 });
    else scenery.bushes.push({ x, y, r: 8 + rng() * 12 });
  }
  // Tyre stacks guarding the outside of every named corner.
  for (const c of track.corners) {
    const p = s[c.sample];
    const turn = p.angle - s[(c.sample - 20 + s.length) % s.length].angle;
    const side = turn > 0 ? -1 : 1; // outside of the turn
    const nx = -Math.sin(p.angle) * side, ny = Math.cos(p.angle) * side;
    for (let k = -1; k <= 1; k++) {
      const along = k * 55;
      scenery.tyres.push({
        x: p.x + nx * (TRACK_HALF_WIDTH + 42) + Math.cos(p.angle) * along,
        y: p.y + ny * (TRACK_HALF_WIDTH + 42) + Math.sin(p.angle) * along,
      });
    }
  }
  // Billboards along the start straight, facing the track.
  const p0 = s[0];
  const bx = -Math.sin(p0.angle), by = Math.cos(p0.angle);
  const texts = ['COASTLINE GP', 'SUNSET SPRINT', 'BRAKE EARLY!'];
  texts.forEach((text, i) => {
    const along = 260 + i * 320;
    const side = i % 2 === 0 ? 1 : -1;
    scenery.billboards.push({
      x: p0.x + Math.cos(p0.angle) * along + bx * side * (TRACK_HALF_WIDTH + 120),
      y: p0.y + Math.sin(p0.angle) * along + by * side * (TRACK_HALF_WIDTH + 120),
      angle: p0.angle, text,
    });
  });
  // One grandstand on the start straight, crowd dots and all.
  scenery.grandstands.push({
    x: p0.x + Math.cos(p0.angle) * 420 - bx * (TRACK_HALF_WIDTH + 210),
    y: p0.y + Math.sin(p0.angle) * 420 - by * (TRACK_HALF_WIDTH + 210),
    angle: p0.angle, crowd: Array.from({ length: 90 }, () => rng()),
  });
  // Boats bobbing in the sea, buoys marking the bay.
  for (const r of def.sea) {
    for (let i = 0; i < 4; i++) {
      const x = r.x0 + 30 + rng() * Math.max(20, (r.x1 - r.x0 - 60));
      const y = r.y0 + 60 + rng() * (r.y1 - r.y0 - 120);
      scenery.boats.push({ x, y, angle: rng() * Math.PI * 2, hue: rng() });
    }
    for (let i = 0; i < 5; i++) {
      scenery.buoys.push({ x: (r.beach === 'e' ? r.x1 - 24 : r.x0 + 24), y: 150 + i * 320 + rng() * 60 });
    }
  }
  // Rock cliffs hugging the inside of the hairpins on the cliff track.
  if (def.id === 'cliff-hairpins') {
    for (const c of track.corners) {
      const p = s[c.sample];
      const turn = p.angle - s[(c.sample - 20 + s.length) % s.length].angle;
      const side = turn > 0 ? 1 : -1; // inside of the turn
      const nx = -Math.sin(p.angle) * side, ny = Math.cos(p.angle) * side;
      scenery.cliffs.push({
        x: p.x + nx * (TRACK_HALF_WIDTH + 95),
        y: p.y + ny * (TRACK_HALF_WIDTH + 95),
        r: 55 + rng() * 30,
      });
    }
  }
  // The lighthouse stands in the eastern bay on its own track.
  if (def.id === 'lighthouse-loop') scenery.lighthouse = { x: 2452, y: 800, r: 30 };
  return scenery;
}

// Draw all scenery in world space. cam is the camera's top-left world
// corner, zoom the camera scale, vw/vh the screen size in world units.
export function drawScenery(ctx, scenery, track, camX, camY, vw, vh, time) {
  const pal = track.palette;
  const onScreen = (x, y, m = 120) => x > camX - m && x < camX + vw + m && y > camY - m && y < camY + vh + m;
  // Cliffs first (they sit behind everything else).
  for (const c of scenery.cliffs) {
    if (!onScreen(c.x, c.y, c.r + 40)) continue;
    ctx.fillStyle = pal.rock;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.r, c.r * 0.75, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(c.x - c.r * 0.2, c.y - c.r * 0.15, c.r * 0.55, c.r * 0.4, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.ellipse(c.x + c.r * 0.25, c.y + c.r * 0.2, c.r * 0.3, c.r * 0.2, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bushes: soft green blobs.
  for (const b of scenery.bushes) {
    if (!onScreen(b.x, b.y)) continue;
    ctx.fillStyle = '#3f6b32';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4d7d3c';
    ctx.beginPath(); ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  // Palm trees: long sunset shadow, trunk, seven fronds.
  for (const p of scenery.palms) {
    if (!onScreen(p.x, p.y, 60)) continue;
    const s = p.s;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(p.x + 16 * s, p.y + 20 * s, 26 * s, 9 * s, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x, p.y + 4 * s); ctx.lineTo(p.x, p.y - 6 * s); ctx.stroke();
    for (let k = 0; k < 7; k++) {
      const a = p.rot + (k / 7) * Math.PI * 2;
      ctx.fillStyle = k % 2 === 0 ? '#2f7a33' : '#3c8f3e';
      ctx.save();
      ctx.translate(p.x, p.y - 6 * s);
      ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(15 * s, 0, 17 * s, 5.5 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#7a5a34';
    ctx.beginPath(); ctx.arc(p.x, p.y + 2 * s, 3.5 * s, 0, Math.PI * 2); ctx.fill();
  }
  // Tyre stacks: three dark rings with a white top.
  for (const t of scenery.tyres) {
    if (!onScreen(t.x, t.y, 30)) continue;
    ctx.fillStyle = '#181818';
    ctx.beginPath(); ctx.arc(t.x, t.y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c2c2c';
    ctx.beginPath(); ctx.arc(t.x, t.y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath(); ctx.arc(t.x, t.y, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  // Billboards: posts and a board with the meeting's name on it.
  for (const b of scenery.billboards) {
    if (!onScreen(b.x, b.y, 90)) continue;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.fillStyle = '#3a2c18';
    ctx.fillRect(-46, -6, 8, 34);
    ctx.fillRect(38, -6, 8, 34);
    ctx.fillStyle = '#fff8e0';
    ctx.fillRect(-58, -34, 116, 30);
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3;
    ctx.strokeRect(-58, -34, 116, 30);
    ctx.fillStyle = '#c0392b';
    ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.text, 0, -13);
    ctx.restore();
  }
  // Grandstand: stepped rows, crowd dots, a roof stripe.
  for (const g of scenery.grandstands) {
    if (!onScreen(g.x, g.y, 140)) continue;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    ctx.fillStyle = '#5a4632';
    ctx.beginPath(); ctx.roundRect(-110, -46, 220, 92, 8); ctx.fill();
    const dotColors = ['#ffd23f', '#ff5347', '#3fa7ff', '#37d67a', '#f4f4f4', '#c77dff'];
    g.crowd.forEach((v, i) => {
      const row = Math.floor(i / 30), col = i % 30;
      ctx.fillStyle = dotColors[Math.floor(v * dotColors.length)];
      ctx.beginPath();
      ctx.arc(-100 + col * 7, -34 + row * 26, 4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#ffb703';
    ctx.fillRect(-110, -52, 220, 8);
    ctx.restore();
  }
  // Boats: white hull, coloured sail/cabin, a wake behind.
  for (const b of scenery.boats) {
    if (!onScreen(b.x, b.y, 50)) continue;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-26, 0, 18, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4f4f4';
    ctx.beginPath(); ctx.roundRect(-20, -8, 40, 16, 7); ctx.fill();
    ctx.fillStyle = b.hue < 0.5 ? '#ff5347' : '#3fa7ff';
    ctx.beginPath(); ctx.roundRect(-6, -6, 16, 12, 3); ctx.fill();
    ctx.restore();
  }
  // Buoys: orange dots bobbing on the water.
  for (const b of scenery.buoys) {
    if (!onScreen(b.x, b.y, 20)) continue;
    ctx.fillStyle = '#ff7f2a';
    ctx.beginPath(); ctx.arc(b.x, b.y + Math.sin(time * 1.4 + b.x) * 3, 6, 0, Math.PI * 2); ctx.fill();
  }
  // The lighthouse: red-white rings in the bay, beam sweeping the water.
  const lh = scenery.lighthouse;
  if (lh && onScreen(lh.x, lh.y, 220)) {
    const beamA = time * 0.6;
    ctx.save();
    ctx.translate(lh.x, lh.y);
    ctx.fillStyle = 'rgba(255,240,170,0.20)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 190, beamA - 0.14, beamA + 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f4f4f4';
    ctx.beginPath(); ctx.arc(0, 0, lh.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath(); ctx.arc(0, 0, lh.r * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4f4f4';
    ctx.beginPath(); ctx.arc(0, 0, lh.r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// Corner names painted on the asphalt, so the track reads from above.
export function drawCornerSigns(ctx, track) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 24px "Trebuchet MS", sans-serif';
  for (const c of track.corners) {
    const p = track.samples[c.sample];
    ctx.save();
    ctx.translate(p.x, p.y);
    // Flip the text on stretches that run right-to-left, so the name
    // always reads left-to-right from above instead of upside down.
    const flipped = Math.cos(p.angle) < 0;
    ctx.rotate(flipped ? p.angle + Math.PI : p.angle);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(c.name, 0, flipped ? TRACK_HALF_WIDTH - 26 : -TRACK_HALF_WIDTH + 26);
    ctx.restore();
  }
  ctx.restore();
}

// How far a world point is from the centreline (used to keep palms off the road).
export function distanceFromRoad(track, x, y) {
  let best = Infinity;
  for (let i = 0; i < track.samples.length; i += 6) {
    const d = Math.hypot(track.samples[i].x - x, track.samples[i].y - y);
    if (d < best) best = d;
  }
  return best;
}

export { lateralOffset };
