// Keyboard and mouse input for Coastline GP. Arrow keys / WASD drive,
// Space is the handbrake, P pauses, R restarts, M mutes. The menu is also
// clickable, so the whole game plays with keyboard and mouse.

export function makeInput() {
  const keys = {};
  const input = {
    up: false, down: false, left: false, right: false, handbrake: false, boost: false,
    pressed: {}, // edge-triggered keys, consumed by the game loop
    onKeyDown: null, onKeyUp: null,
    attach() {
      window.addEventListener('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
        if (!e.repeat) this.pressed[e.key.toLowerCase()] = true;
        keys[e.key.toLowerCase()] = true;
        this.sync();
        if (this.onKeyDown) this.onKeyDown(e.key.toLowerCase());
      });
      window.addEventListener('keyup', (e) => {
        keys[e.key.toLowerCase()] = false;
        this.sync();
        if (this.onKeyUp) this.onKeyUp(e.key.toLowerCase());
      });
      window.addEventListener('blur', () => {
        for (const k of Object.keys(keys)) keys[k] = false;
        this.sync();
      });
    },
    sync() {
      this.up = !!(keys['arrowup'] || keys['w']);
      this.down = !!(keys['arrowdown'] || keys['s']);
      this.left = !!(keys['arrowleft'] || keys['a']);
      this.right = !!(keys['arrowright'] || keys['d']);
      this.handbrake = !!keys[' '];
      this.boost = !!(keys['shift']); // either Shift key: NITRO
    },
    consume(key) {
      if (this.pressed[key]) { delete this.pressed[key]; return true; }
      return false;
    },
    clearPressed() { this.pressed = {}; },
  };
  return input;
}
