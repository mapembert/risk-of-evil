// sims: every player presses Continue on Malgrath's splash at once
const { Game } = require('../../game.js');
const t = Game.prototype.tick;
Game.prototype.tick = function () { if (this.splash) for (const id of this.players.keys()) this.onSplashOk(id); return t.call(this); };
