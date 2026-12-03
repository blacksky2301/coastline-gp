// Bootstrap for Coastline GP: build the game, apply any screenshot hook,
// and hand the live game to the window for play-testing.

import { makeGame } from './game.js';
import { applyShot } from './shots.js';

const game = makeGame();
game.init();
applyShot(game, new URLSearchParams(window.location.search));
window.__coastlineGP = game;
