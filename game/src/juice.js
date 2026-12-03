// Race juice for Coastline GP: the score and the feel. Points for the
// things that make a race worth watching — overtakes, drifts, clean sectors,
// perfect corners — announced as big centre text with a formula line, the
// way the best arcade games do it. Also owns camera shake, the finish
// confetti, and the slipstream bonus for tucking in behind a rival.
//   OVERTAKE +250 · DRIFT +10/s · CLEAN SECTOR +150 · PERFECT CORNER +300

export const SCORE = { OVERTAKE: 250, DRIFT_PER_SEC: 10, CLEAN_SECTOR: 150, PERFECT_CORNER: 300 };

export function makeJuice(callbacks) {
  const juice = {
    score: 0,
    driftBank: 0, driftBankTime: 0, wasDrifting: false,
    shakeAmp: 0,
    confetti: [], // {x, y, vx, vy, color, size, rot, vr}
    perfectCorners: 0,
    // --- scoring events (game.js calls these when they happen) ---
    noteOvertake(rivalName) {
      this.score += SCORE.OVERTAKE;
      callbacks.onEvent(`OVERTAKE! +${SCORE.OVERTAKE}`, `${rivalName.toUpperCase()} PASSED · ${SCORE.OVERTAKE} PTS`);
      callbacks.onLog(`OVERTAKE — ${rivalName} passed (+${SCORE.OVERTAKE})`);
      callbacks.onScore(this.score);
    },
    noteSector(clean, sectorName) {
      if (!clean) return;
      this.score += SCORE.CLEAN_SECTOR;
      callbacks.onEvent(`CLEAN ${sectorName} +${SCORE.CLEAN_SECTOR}`, `NO OFF-TRACK · ${SCORE.CLEAN_SECTOR} PTS`);
      callbacks.onLog(`CLEAN ${sectorName} (+${SCORE.CLEAN_SECTOR})`);
      callbacks.onScore(this.score);
    },
    notePerfectCorner(cornerName, delta) {
      this.score += SCORE.PERFECT_CORNER;
      this.perfectCorners += 1;
      callbacks.onEvent(`PERFECT CORNER +${SCORE.PERFECT_CORNER}`, `${cornerName} · ON THE LINE · ${SCORE.PERFECT_CORNER} PTS`);
      callbacks.onLog(`PERFECT ${cornerName} ${delta || ''} (+${SCORE.PERFECT_CORNER})`);
      callbacks.onScore(this.score);
    },
    // NITRO: no points, just the shout — the boost itself is the reward.
    noteNitro() {
      callbacks.onEvent('NITRO!', 'BOOST +18% TOP SPEED · DRIFT & SLIPSTREAM TO RECHARGE');
      callbacks.onLog('NITRO fired');
    },
    noteLap(final) {
      callbacks.onEvent(final ? 'FINAL LAP!' : '', '');
    },
    // --- per-frame feel: drift banking, shake decay, confetti fall ---
    update(dt, player, slipstreamActive) {
      // Drift: bank +10/s while sliding, pay out when the drift ends.
      if (player.drifting && Math.abs(player.speed) > 120) {
        this.driftBank += SCORE.DRIFT_PER_SEC * dt;
        this.driftBankTime += dt;
        this.wasDrifting = true;
      } else if (this.wasDrifting) {
        const pts = Math.round(this.driftBank);
        if (pts >= 50) {
          this.score += pts;
          callbacks.onEvent(`DRIFT +${pts}`, `${this.driftBankTime.toFixed(1)}s DRIFT · 10 PTS/S`);
          callbacks.onLog(`DRIFT ${this.driftBankTime.toFixed(1)}s (+${pts})`);
          callbacks.onScore(this.score);
        }
        this.driftBank = 0;
        this.driftBankTime = 0;
        this.wasDrifting = false;
      }
      // Slipstream: a small speed bonus is applied by the game; the tag
      // shows once you have held the tow for a second and a half.
      if (slipstreamActive) player.slipstream += dt;
      else player.slipstream = 0;
      // Shake decays fast; confetti falls and flutters.
      this.shakeAmp = Math.max(0, this.shakeAmp - dt * 26);
      for (const c of this.confetti) {
        c.vy += 320 * dt;
        c.x += c.vx * dt + Math.sin(c.y * 0.05) * 20 * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
      }
      this.confetti = this.confetti.filter((c) => c.y < 900);
    },
    addShake(amount) {
      this.shakeAmp = Math.min(14, this.shakeAmp + amount);
    },
    spawnConfetti(W) {
      const colors = ['#ffd23f', '#ff5347', '#37d67a', '#3fa7ff', '#c77dff', '#f4f4f4'];
      for (let i = 0; i < 160; i++) {
        this.confetti.push({
          x: Math.random() * W, y: -20 - Math.random() * 160,
          vx: (Math.random() - 0.5) * 60, vy: 40 + Math.random() * 90,
          color: colors[i % colors.length], size: 5 + Math.random() * 6,
          rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 8,
        });
      }
    },
    draw(ctx, W, H) {
      if (this.confetti.length === 0) return;
      ctx.save();
      for (const c of this.confetti) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
        ctx.restore();
      }
      ctx.restore();
    },
  };
  return juice;
}
