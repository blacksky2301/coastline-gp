// Canvas rendering for Coastline GP: warm sunset palettes, a camera zoomed
// in close enough that the cars read at a glance (~100 px long on a 1280 px
// frame), the asphalt ribbon with kerbs and painted corner names, a
// start/finish gantry, skid marks, speed lines, camera shake, confetti,
// and a minimap. The coast — sea, beach, palms, lighthouse — is drawn by
// scenery.js; this file owns the camera, the road and the cars.

import { TRACK_HALF_WIDTH } from './tracks.js';
import { drawScenery, drawCornerSigns } from './scenery.js';

export function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const renderer = {
    skidMarks: [], // rear-axle points of cars sliding, drawn as twin dark lines
    resize() {
      canvas.width = window.innerWidth * window.devicePixelRatio;
      canvas.height = window.innerHeight * window.devicePixelRatio;
      canvas.style.width = window.innerWidth + 'px';
      canvas.style.height = window.innerHeight + 'px';
    },
    draw(state, dt) {
      const dpr = window.devicePixelRatio || 1;
      const W = canvas.width / dpr, H = canvas.height / dpr;
      const track = state.track, player = state.player;
      const pal = track.palette;
      // Camera: zoomed in ~2.1x so the cars are big; eases out a touch at
      // top speed (a zoom-out kick) and looks further ahead the faster you go.
      const speedRatio = Math.min(1, Math.abs(player.speed) / player.def.topSpeed);
      const targetZoom = 2.12 - speedRatio * 0.24;
      state.zoom = state.zoom + (targetZoom - state.zoom) * Math.min(1, dt * 3);
      const zoom = state.zoom;
      // Look down the road, not where the car points: mid-drift the car
      // can be sideways, and the camera must stay on the track ahead.
      const dirAngle = track.samples[player.sample].angle;
      // A staged shot may override the look-ahead (see shots.js): the
      // overtake cover uses a short look so the player sits mid-frame
      // instead of at the bottom edge, behind the bottom HUD strip.
      const look = state.shotLook ?? (80 + speedRatio * 90);
      const lookX = player.x + Math.cos(dirAngle) * look;
      const lookY = player.y + Math.sin(dirAngle) * look;
      // Shake from juice (contact, off-track) jitters the camera a few px.
      const sh = state.shake || 0;
      const shX = (Math.random() - 0.5) * sh, shY = (Math.random() - 0.5) * sh;
      const camX = lookX - W / (2 * zoom) + shX;
      const camY = lookY - H / (2 * zoom) + shY;
      const vw = W / zoom, vh = H / zoom;

      this.drawBackdrop(camX, camY, W, H, zoom, track, state.timeSec);
      const scale = dpr * zoom;
      ctx.setTransform(scale, 0, 0, scale, -camX * scale, -camY * scale);
      this.drawTrack(track);
      drawCornerSigns(ctx, track);
      this.drawStartLine(track);
      this.drawGantry(track);
      this.drawSkids();
      for (const car of state.cars) {
        if (car.skid > 0.25 && Math.abs(car.speed) > 120) this.addSkid(car);
      }
      drawScenery(ctx, state.scenery, track, camX, camY, vw, vh, state.timeSec);
      // Rivals first so the player draws on top.
      for (const car of state.cars) if (car !== player) this.drawCar(car);
      this.drawCar(player);
      // Screen-space overlays: warm vignette, speed lines, confetti.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawVignette(W, H, pal);
      if (state.phase === 'countdown' || state.phase === 'racing' || state.phase === 'finished') {
        this.drawSpeedLines(player, W, H);
      }
      if (track.def.rain) this.drawRain(W, H, state.timeSec);
      if (state.juice) state.juice.draw(ctx, W, H);
      this.drawMinimap(state);
    },
    drawBackdrop(camX, camY, W, H, zoom, track, time) {
      const pal = track.palette;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Warm grass with mown stripes scrolling with the camera.
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, pal.grassA); g.addColorStop(1, pal.grassB);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      const stripe = 240 * zoom;
      const off = ((-camY * zoom) % stripe + stripe) % stripe;
      for (let y = off - stripe; y < H; y += stripe) ctx.fillRect(0, y, W, stripe / 2);
      // Sea + beach along each coast rect, with animated foam.
      for (const r of track.def.sea) {
        const sx0 = (r.x0 - camX) * zoom, sx1 = (r.x1 - camX) * zoom;
        if (sx1 < 0 || sx0 > W) continue;
        const seaGrad = ctx.createLinearGradient(sx0, 0, sx1, 0);
        seaGrad.addColorStop(0, pal.seaDeep);
        seaGrad.addColorStop(1, pal.sea);
        ctx.fillStyle = seaGrad;
        ctx.fillRect(Math.max(0, sx0), 0, Math.min(W, sx1) - Math.max(0, sx0), H);
        // Beach band on the land side of the sea rect.
        const beachW = 95 * zoom;
        if (r.beach === 'e') {
          ctx.fillStyle = pal.sand;
          ctx.fillRect(Math.max(0, sx1), 0, Math.min(W, sx1 + beachW) - Math.max(0, sx1), H);
          // Foam line where the water meets the sand, breathing with the waves.
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          for (let y = 0; y < H; y += 64) {
            const fy = ((y + time * 26) % (H + 64)) - 32;
            ctx.beginPath();
            ctx.ellipse(Math.max(0, sx1) + Math.sin(time * 1.1 + y * 0.05) * 5, fy, 22 * zoom * 0.6 + 8, 6, 0.3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = pal.sand;
          ctx.fillRect(Math.max(0, sx0 - beachW), 0, Math.min(W, sx0) - Math.max(0, sx0 - beachW), H);
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          for (let y = 0; y < H; y += 64) {
            const fy = ((y + time * 26) % (H + 64)) - 32;
            ctx.beginPath();
            ctx.ellipse(Math.min(W, sx0) + Math.sin(time * 1.1 + y * 0.05) * 5, fy, 22 * zoom * 0.6 + 8, 6, -0.3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // A few wave arcs out in the water.
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const wx = ((sx0 + sx1) / 2 + (i - 1.5) * 70 * zoom + Math.sin(time * 0.5 + i) * 12) % W;
          const wy = ((i * 197 + time * 18) % (H + 80)) - 40;
          ctx.beginPath(); ctx.arc(wx, wy, 26, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
        }
      }
    },
    drawTrack(track) {
      const s = track.samples;
      const pal = track.palette;
      // Outer kerb (red/white) then asphalt, then centre dashes.
      this.strokePath(s, TRACK_HALF_WIDTH + 10, '#e8e8e8');
      this.strokePath(s, TRACK_HALF_WIDTH + 4, pal.kerb);
      this.strokePath(s, TRACK_HALF_WIDTH, pal.asphalt);
      this.strokePath(s, TRACK_HALF_WIDTH - 6, pal.asphalt2);
      // Wet road (rain track): a pale reflective sheen down the asphalt.
      if (track.def.rain) {
        ctx.save();
        ctx.globalAlpha = 0.18;
        this.strokePath(s, TRACK_HALF_WIDTH - 14, '#bcd8ff');
        ctx.restore();
      }
      // Edge lines.
      this.strokePath(s, TRACK_HALF_WIDTH - 2, '#f5f5f5', 2);
      // Centre dashes.
      ctx.save();
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 3;
      ctx.setLineDash([26, 34]);
      ctx.beginPath();
      s.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    },
    strokePath(samples, halfWidth, color, width) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width || halfWidth * 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      samples.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    },
    drawStartLine(track) {
      const p = track.samples[0];
      const w = TRACK_HALF_WIDTH;
      const sq = 11.5, cols = Math.floor((w * 2) / sq);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
          ctx.fillRect(-w + c * sq, -sq + r * sq, sq, sq);
        }
      }
      ctx.restore();
      // "START" painted on the asphalt just before the line.
      ctx.save();
      ctx.translate(p.x - Math.cos(p.angle) * 70, p.y - Math.sin(p.angle) * 70);
      ctx.rotate(p.angle);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('START', 0, 9);
      ctx.restore();
    },
    drawGantry(track) {
      // Start/finish gantry: two posts and a banner across the road.
      const p = track.samples[0];
      const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      const w = TRACK_HALF_WIDTH + 16;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = '#222a35';
      ctx.fillRect(-6, -w - 14, 12, 16);
      ctx.fillRect(-6, w - 2, 12, 16);
      ctx.fillStyle = '#ffb703';
      ctx.fillRect(-8, -w - 10, 16, 2 * w + 20);
      // Banner text reads across the road, top to bottom.
      ctx.save();
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#1a1200';
      ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('COASTLINE GP', 0, 5);
      ctx.restore();
      ctx.restore();
    },
    addSkid(car) {
      const back = 16;
      const bx = car.x - Math.cos(car.angle) * back, by = car.y - Math.sin(car.angle) * back;
      const px = -Math.sin(car.angle), py = Math.cos(car.angle);
      const last = this.skidMarks[this.skidMarks.length - 1];
      // A gap breaks the line: a new skid starts a fresh stroke.
      if (last && Math.hypot(last.x - bx, last.y - by) > 40) this.skidMarks.push(null);
      this.skidMarks.push({ x: bx, y: by, px, py });
      if (this.skidMarks.length > 600) this.skidMarks.splice(0, this.skidMarks.length - 600);
    },
    drawSkids() {
      ctx.save();
      ctx.strokeStyle = '#1c1c1c';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (const side of [1, -1]) {
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        let pen = false;
        for (const m of this.skidMarks) {
          if (!m) { pen = false; continue; }
          const x = m.x + m.px * 8 * side, y = m.y + m.py * 8 * side;
          if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
        }
        ctx.stroke();
      }
      ctx.restore();
    },
    drawCar(car) {
      const d = car.def;
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);
      // Long sunset shadow, thrown toward the low sun.
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(8, 10, 26, 14, 0, 0, Math.PI * 2); ctx.fill();
      // Body by silhouette: GT long nose, hatch short and wide, prototype sleek.
      ctx.fillStyle = d.dark;
      if (d.shape === 'hatch') {
        ctx.beginPath(); ctx.roundRect(-20, -13, 40, 26, 8); ctx.fill();
        ctx.fillStyle = d.color;
        ctx.beginPath(); ctx.roundRect(-19, -12, 38, 24, 7); ctx.fill();
      } else if (d.shape === 'proto') {
        ctx.beginPath();
        ctx.moveTo(28, 0); ctx.lineTo(14, -9); ctx.lineTo(-20, -10);
        ctx.lineTo(-26, -6); ctx.lineTo(-26, 6); ctx.lineTo(-20, 10); ctx.lineTo(14, 9);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.moveTo(26, 0); ctx.lineTo(13, -8); ctx.lineTo(-19, -9);
        ctx.lineTo(-24, -5); ctx.lineTo(-24, 5); ctx.lineTo(-19, 9); ctx.lineTo(13, 8);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.roundRect(-24, -11, 48, 22, 7); ctx.fill();
        ctx.fillStyle = d.color;
        ctx.beginPath(); ctx.roundRect(-23, -10, 46, 20, 6); ctx.fill();
      }
      // Cabin + windshield.
      ctx.fillStyle = '#16222e';
      if (d.shape === 'proto') { ctx.beginPath(); ctx.roundRect(-4, -7, 15, 14, 6); ctx.fill(); }
      else { ctx.beginPath(); ctx.roundRect(-6, -8, 16, 16, 4); ctx.fill(); }
      ctx.fillStyle = 'rgba(180,220,255,0.85)';
      ctx.beginPath(); ctx.roundRect(6, -7, 5, 14, 2); ctx.fill();
      // Rear wing (hatch gets a big one) and nose stripe.
      ctx.fillStyle = d.dark;
      if (d.shape === 'hatch') ctx.fillRect(-23, -15, 5, 30);
      else ctx.fillRect(-26, -12, 4, 24);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(14, -2, 9, 4);
      // Wheels.
      ctx.fillStyle = '#111';
      const wheelY = d.shape === 'hatch' ? 13 : 12;
      for (const [wx, wy] of [[14, -wheelY], [14, wheelY - 2], [-15, -wheelY], [-15, wheelY - 2]]) {
        ctx.beginPath(); ctx.roundRect(wx, wy, 10, 5, 2); ctx.fill();
      }
      // Headlights.
      ctx.fillStyle = '#fff8c0';
      ctx.beginPath(); ctx.arc(23, -6, 2.5, 0, Math.PI * 2); ctx.arc(23, 6, 2.5, 0, Math.PI * 2); ctx.fill();
      // NITRO flame: a blue-orange jet from the exhaust while boosting.
      if (car.boosting) {
        const fl = 14 + Math.random() * 12;
        ctx.fillStyle = '#3fa7ff';
        ctx.beginPath();
        ctx.moveTo(-26, -5); ctx.lineTo(-26 - fl, 0); ctx.lineTo(-26, 5);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ff9f1c';
        ctx.beginPath();
        ctx.moveTo(-26, -3); ctx.lineTo(-26 - fl * 0.6, 0); ctx.lineTo(-26, 3);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // Name tag above rivals.
      if (car.name) {
        ctx.save();
        ctx.translate(car.x, car.y - 36);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        const w = ctx.measureText(car.name).width + 12;
        ctx.beginPath(); ctx.roundRect(-w / 2, -11, w, 18, 8); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(car.name, 0, 3);
        ctx.restore();
      }
      // Off-track dust puff.
      if (car.offTrack && Math.abs(car.speed) > 120) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = '#d9b380';
        ctx.beginPath(); ctx.arc(car.x - Math.cos(car.angle) * 20, car.y - Math.sin(car.angle) * 20, 12 + Math.random() * 8, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    },
    drawRain(W, H, time) {
      // Diagonal rain streaks, falling fast and wrapping around the frame.
      // v4: brighter and denser than v3 — v3's rain read as a dull grey
      // wash over a dark track; the streaks themselves are the signal.
      ctx.save();
      ctx.strokeStyle = 'rgba(215,232,255,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 120; i++) {
        const x = ((i * 137.5 + time * 60) % (W + 40)) - 20;
        const y = ((i * 89.3 + time * 900) % (H + 40)) - 20;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 7, y + 22);
      }
      ctx.stroke();
      ctx.restore();
    },
    drawVignette(W, H, pal) {
      // Warm sunset vignette: golden at the top, darkened corners.
      const g = ctx.createRadialGradient(W / 2, H * 0.42, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72);
      g.addColorStop(0, 'rgba(255,180,80,0)');
      g.addColorStop(0.75, 'rgba(255,140,40,0.05)');
      g.addColorStop(1, 'rgba(20,10,30,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    },
    drawSpeedLines(player, W, H) {
      const ratio = Math.min(1, Math.abs(player.speed) / 430);
      if (ratio < 0.45) return;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      const cx = W / 2, cy = H / 2;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + (Date.now() * 0.0012);
        const r1 = Math.min(W, H) * 0.40, r2 = r1 + 34 * ratio;
        ctx.globalAlpha = 0.3 * ratio;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();
    },
    drawMinimap(state) {
      const mm = document.getElementById('minimap');
      if (!mm) return;
      const mctx = mm.getContext('2d');
      const W = mm.width, H = mm.height;
      mctx.clearRect(0, 0, W, H);
      const track = state.track;
      // Fit the world bounds into the minimap.
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of track.samples) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      const sx = (W - 24) / (maxX - minX), sy = (H - 24) / (maxY - minY);
      const sc = Math.min(sx, sy);
      const ox = 12 - minX * sc, oy = 12 - minY * sc;
      mctx.strokeStyle = '#e8e8e8';
      mctx.lineWidth = 5;
      mctx.lineJoin = 'round';
      mctx.beginPath();
      track.samples.forEach((p, i) => i === 0 ? mctx.moveTo(p.x * sc + ox, p.y * sc + oy) : mctx.lineTo(p.x * sc + ox, p.y * sc + oy));
      mctx.closePath(); mctx.stroke();
      // Start line tick.
      const p0 = track.samples[0];
      mctx.strokeStyle = '#ffd23f'; mctx.lineWidth = 3;
      mctx.beginPath();
      mctx.moveTo(p0.x * sc + ox - 5, p0.y * sc + oy);
      mctx.lineTo(p0.x * sc + ox + 5, p0.y * sc + oy);
      mctx.stroke();
      // Cars as dots: player gold, rivals white.
      for (const car of state.cars) {
        mctx.fillStyle = car === state.player ? '#ffb703' : '#fff';
        mctx.beginPath();
        mctx.arc(car.x * sc + ox, car.y * sc + oy, car === state.player ? 5 : 3.5, 0, Math.PI * 2);
        mctx.fill();
      }
    },
  };
  return renderer;
}
