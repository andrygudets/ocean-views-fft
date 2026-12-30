/* The lantern of a buoy: numbers in, numbers out, it knows nothing of three.js and of the page. It shines by day and by night; the rhythm and the power are chosen by eye.
   new Lantern({ state, reach, color, power, period, flash }) — the last four as the params of the module (module.json), state and reach at the start.
   state — one of STATES, belongs to the owner, who may change it at any time: off — it does not shine, its lamp is off and nothing is counted; flash — as a lateral buoy, one flash of flash seconds in every
   period, in the rhythm of time; steady — it burns all the time.
   step(time, at) — one frame: at — where the lantern is, [x, y, z], m. After it: shine — 0…1, how bright it is now; lamp — { at, color, power, peak, reach, on },
   the lamp for what is around it (common/objects/seaobject.js), the same object all the time. reach is not touched here: it belongs to whoever owns the lantern */
class Lantern {
  static STATES = ['off', 'flash', 'steady'];
  static EDGE = 0.12;                                                 /* s: soft beginning and end of a flash */
  constructor({ state, reach, color, power, period, flash }){
    Object.assign(this, { state, power, period, flash });
    this.shine = 0;
    this.lamp = { at: [0, 0, 0], color, power: 0, peak: 0, reach, on: state !== 'off' };   /* before the first step it stands nowhere */
  }
  step(time, at){
    const { EDGE } = Lantern, { state, lamp, power, period, flash } = this, t = time % period;
    lamp.on = state !== 'off';
    this.shine = state === 'steady' ? 1 : state === 'flash' ? smooth(0, EDGE, t) * smooth(0, EDGE, flash - t) : 0;
    lamp.at = at; lamp.peak = power; lamp.power = power * this.shine;
  }
}
