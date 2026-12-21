/* Spoon Flick rules: prizes, promo maths and flight physics.
   No DOM in here, so the same file runs in the browser (window.HoopGame) and under node:test. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HoopGame = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** One hoop per flavor. */
  const SHOTS = 8;

  /** Playfield in SVG units. x grows to the right, y grows downward. */
  const FIELD = Object.freeze({
    w: 560, h: 420,
    table: 362,          // y of the table top
    rimY: 300,           // y of the bowl rim
    open: 50,            // a hoop this close to the bowl centre drops in
    rim: 70,             // up to here it hits the rim instead
    hoopR: 11,
    pivotX: 110, pivotY: 352, spoonLen: 116,
    restDeg: 12,         // spoon angle at rest, leaning toward the bowl
    bendDeg: 52,         // how far it bends back at full power
    chargeTime: 0.85,    // seconds from empty to full power
    gravity: 1400,
    launchDeg: 60,
    vMin: 400, vMax: 760,
  });

  /** PLACEHOLDER OFFERS: change the prizes here. pct is the share taken off, ship means free shipping. */
  const PROMOS = Object.freeze({
    HOOP10: Object.freeze({ pct: 0.10, ship: false, msg: '10% off applied' }),
    MILKRUN: Object.freeze({ pct: 0, ship: true, msg: 'Free shipping applied' }),
    CRUNCH12: Object.freeze({ pct: 0.12, ship: false, msg: '12% off applied' }),
    GOLDENSPOON: Object.freeze({ pct: 0.15, ship: true, msg: '15% off and free shipping applied' }),
  });

  /** Best prize first. min is the number of hoops that must land. */
  const PRIZES = Object.freeze([
    Object.freeze({ min: 7, tier: 'gold', code: 'GOLDENSPOON', title: 'Golden spoon!', desc: '15% off and free shipping', short: '15% off + free shipping', color: '#F6CF3A' }),
    Object.freeze({ min: 5, tier: 'silver', code: 'CRUNCH12', title: 'Silver spoon!', desc: '12% off your order', short: '12% off', color: '#C9CED6' }),
    Object.freeze({ min: 3, tier: 'bronze', code: 'MILKRUN', title: 'Bronze spoon!', desc: 'Free shipping on your order', short: 'Free shipping', color: '#D08B4C' }),
  ]);

  /** Where the bowl sits for each shot: centre c, swing a, seconds per swing. */
  const LEVELS = Object.freeze([
    { c: 330, a: 0, period: 1 }, { c: 440, a: 0, period: 1 },
    { c: 385, a: 60, period: 4.4 }, { c: 385, a: 60, period: 4.4 },
    { c: 385, a: 85, period: 3.4 }, { c: 385, a: 85, period: 3.4 },
    { c: 385, a: 85, period: 2.7 }, { c: 385, a: 85, period: 2.7 },
  ].map(Object.freeze));

  const RIM_BOUNCE = 0.42, RIM_IN_SPEED = 90, RIM_OUT_SPEED = 170;
  const TABLE_BOUNCE = 0.38, TABLE_DRAG = 0.55, REST_SPEED = 140, MAX_BOUNCES = 3, OFFSCREEN = 40;
  const MIN_HOLD = 0.09;     // shorter holds count as an accidental tap
  const WHIP_TIME = 0.07;    // the spoon snapping forward before the hoop leaves it
  const SETTLE_TIME = 0.85;  // pause after a hoop lands or misses
  const BOWL_EASE = 5;       // how eagerly the bowl follows its target position
  const MILK_BASE = '#FFFDF6', MILK_MIN = 0.16, MILK_PER_HOOP = 0.05, MILK_MAX = 0.5;

  const rad = deg => deg * Math.PI / 180;
  const clamp01 = v => Math.min(1, Math.max(0, v));

  /**
   * @param {unknown} code what the customer typed
   * @returns {{code:string,pct:number,ship:boolean,msg:string}|null}
   */
  function promoFor(code) {
    const key = String(code ?? '').trim().toUpperCase();
    return Object.hasOwn(PROMOS, key) ? { code: key, ...PROMOS[key] } : null;
  }

  /**
   * @param {number} score hoops that landed in the bowl
   * @returns {typeof PRIZES[number]|null}
   */
  function prizeFor(score) {
    if (typeof score !== 'number' || !Number.isFinite(score)) return null;
    return PRIZES.find(prize => score >= prize.min) || null;
  }

  /**
   * Order totals. The subscription comes off first, then the promo, then shipping is decided.
   * @param {number} subtotal
   * @param {boolean} subscribed
   * @param {unknown} code
   * @param {{subRate:number,free:number,ship:number}} cfg
   */
  function cartTotals(subtotal, subscribed, code, cfg) {
    const dSub = subscribed ? subtotal * cfg.subRate : 0;
    const promo = promoFor(code);
    const dPromo = promo ? (subtotal - dSub) * promo.pct : 0;
    const after = subtotal - dSub - dPromo;
    const ship = after >= cfg.free || (promo !== null && promo.ship) ? 0 : cfg.ship;
    return { dSub, promo, dPromo, after, ship, total: after + ship };
  }

  /** Power for a hold of t seconds: climbs to 1, then swings back down, and so on. */
  function powerAt(t) {
    const u = (Math.max(0, t) / FIELD.chargeTime) % 2;
    return u <= 1 ? u : 2 - u;
  }

  /** Spoon angle in degrees from upright; positive leans toward the bowl. */
  function spoonDeg(power) {
    return FIELD.restDeg - clamp01(power) * FIELD.bendDeg;
  }

  /** Centre of the spoon head for a given spoon angle. */
  function spoonHead(deg) {
    const a = rad(deg);
    return { x: FIELD.pivotX + FIELD.spoonLen * Math.sin(a), y: FIELD.pivotY - FIELD.spoonLen * Math.cos(a) };
  }

  /** Hoops always leave the spoon from its resting position. */
  const LAUNCH = Object.freeze(spoonHead(FIELD.restDeg));

  function launchVelocity(power) {
    const speed = FIELD.vMin + clamp01(power) * (FIELD.vMax - FIELD.vMin);
    const a = rad(FIELD.launchDeg);
    return { vx: speed * Math.cos(a), vy: -speed * Math.sin(a) };
  }

  /** Position on the free-flight arc, t seconds after launch. */
  function pointAt(power, t) {
    const { vx, vy } = launchVelocity(power);
    return { x: LAUNCH.x + vx * t, y: LAUNCH.y + vy * t + FIELD.gravity * t * t / 2 };
  }

  /** x where the arc comes back down through the height of the bowl rim. */
  function landingX(power) {
    const { vx, vy } = launchVelocity(power);
    const g = FIELD.gravity, drop = FIELD.rimY - LAUNCH.y;
    return LAUNCH.x + vx * (-vy + Math.sqrt(vy * vy + 2 * g * drop)) / g;
  }

  /** Where the bowl wants to be for shot number `shot` (0-based) at round time t. */
  function bowlTarget(shot, t) {
    const index = Math.min(LEVELS.length - 1, Math.max(0, Math.trunc(shot) || 0));
    const level = LEVELS[index];
    return level.c + level.a * Math.sin(2 * Math.PI * t / level.period);
  }

  /** A hoop that has just left the spoon. */
  function newHoop(power) {
    return { ...LAUNCH, ...launchVelocity(power), state: 'fly', bounces: 0, event: null };
  }

  function hitRimPlane(hoop, x, vy, bowlX) {
    const offset = x - bowlX, distance = Math.abs(offset);
    if (distance <= FIELD.open) return { ...hoop, x, y: FIELD.rimY, vx: 0, vy: 0, state: 'in', event: 'catch' };
    if (distance > FIELD.rim) return null;
    const inner = distance < (FIELD.open + FIELD.rim) / 2;
    const away = offset > 0 ? 1 : -1;
    const vx = inner ? -away * RIM_IN_SPEED : away * RIM_OUT_SPEED;
    return { ...hoop, x, y: FIELD.rimY - 1, vx, vy: -vy * RIM_BOUNCE, bounces: hoop.bounces + 1, event: 'rim' };
  }

  function hitTable(hoop, x, vy) {
    const y = FIELD.table - FIELD.hoopR;
    if (Math.abs(vy) < REST_SPEED || hoop.bounces >= MAX_BOUNCES) return { ...hoop, x, y, vx: 0, vy: 0, state: 'miss', event: 'miss' };
    return { ...hoop, x, y, vx: hoop.vx * TABLE_DRAG, vy: -vy * TABLE_BOUNCE, bounces: hoop.bounces + 1, event: 'bounce' };
  }

  /**
   * Advance a flying hoop by dt seconds. Returns a new hoop; `event` says what happened in this step:
   * 'catch', 'rim', 'bounce', 'miss' or null. Finished hoops are returned untouched.
   */
  function stepHoop(hoop, dt, bowlX) {
    if (hoop.state !== 'fly') return hoop;
    const vy = hoop.vy + FIELD.gravity * dt;
    const x = hoop.x + hoop.vx * dt;
    const y = hoop.y + (hoop.vy + vy) / 2 * dt;
    if (hoop.y < FIELD.rimY && y >= FIELD.rimY && vy > 0) {
      const hit = hitRimPlane(hoop, x, vy, bowlX);
      if (hit) return hit;
    }
    if (y >= FIELD.table - FIELD.hoopR) return hitTable(hoop, x, vy);
    if (x < -OFFSCREEN || x > FIELD.w + OFFSCREEN) return { ...hoop, x, y, state: 'miss', event: 'miss' };
    return { ...hoop, x, y, vy, event: null };
  }

  const NO_EVENTS = Object.freeze([]);

  /** A frozen copy of the round with `patch` applied; events never carry over from the last step. */
  const next = (round, patch) => Object.freeze({ ...round, events: NO_EVENTS, ...patch });

  /**
   * One round is SHOTS hoops. phase: 'ready' (hoop on the spoon), 'charge' (held down), 'whip' (spoon
   * snapping forward), 'fly', 'settle' (short pause after a result) or 'done'.
   */
  function newRound() {
    return Object.freeze({
      phase: 'ready', shot: 0, score: 0, results: NO_EVENTS,
      clock: 0, held: 0, power: 0, timer: 0, launchedAt: -1,
      bowlX: bowlTarget(0, 0), hoop: null, events: NO_EVENTS,
    });
  }

  function press(round) {
    return round.phase === 'ready' ? next(round, { phase: 'charge', held: 0, power: 0 }) : round;
  }

  function cancel(round) {
    return round.phase === 'charge' ? next(round, { phase: 'ready', held: 0, power: 0 }) : round;
  }

  function release(round) {
    if (round.phase !== 'charge') return round;
    return round.held < MIN_HOLD ? cancel(round) : next(round, { phase: 'whip', timer: WHIP_TIME });
  }

  function tickFlight(round, base, dt) {
    const hoop = stepHoop(round.hoop, dt, base.bowlX);
    const events = hoop.event ? Object.freeze([hoop.event]) : NO_EVENTS;
    if (hoop.state === 'fly') return next(round, { ...base, hoop, events });
    const caught = hoop.state === 'in';
    return next(round, {
      ...base, hoop, events, phase: 'settle', timer: SETTLE_TIME,
      score: round.score + (caught ? 1 : 0), results: Object.freeze([...round.results, caught]),
    });
  }

  function tickSettle(round, base, dt) {
    if (round.timer - dt > 0) return next(round, { ...base, timer: round.timer - dt });
    const shot = round.shot + 1;
    if (shot >= SHOTS) return next(round, { ...base, phase: 'done', timer: 0, events: Object.freeze(['done']) });
    return next(round, { ...base, phase: 'ready', shot, timer: 0, held: 0, power: 0, hoop: null, events: Object.freeze(['load']) });
  }

  /**
   * Advance the round by dt seconds. Returns a new frozen round; `events` lists what happened in this
   * step: 'launch', 'catch', 'rim', 'bounce', 'miss', 'load' (next hoop is on the spoon) or 'done'.
   */
  function tick(round, dt) {
    const clock = round.clock + dt;
    const bowlX = round.bowlX + (bowlTarget(round.shot, clock) - round.bowlX) * Math.min(1, dt * BOWL_EASE);
    const base = { clock, bowlX };
    if (round.phase === 'charge') {
      const held = round.held + dt;
      return next(round, { ...base, held, power: powerAt(held) });
    }
    if (round.phase === 'whip') {
      if (round.timer - dt > 0) return next(round, { ...base, timer: round.timer - dt });
      return next(round, { ...base, phase: 'fly', timer: 0, launchedAt: clock, hoop: newHoop(round.power), events: Object.freeze(['launch']) });
    }
    if (round.phase === 'fly') return tickFlight(round, base, dt);
    if (round.phase === 'settle') return tickSettle(round, base, dt);
    return next(round, base);
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex));
    return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null;
  }

  const rgbToHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

  /** Milk colour after these flavor colours landed in it: creamy at first, stronger with every hoop. */
  function mixMilk(colors) {
    const base = hexToRgb(MILK_BASE);
    const landed = (colors || []).map(hexToRgb).filter(Boolean);
    if (!landed.length) return rgbToHex(base);
    const strength = Math.min(MILK_MAX, MILK_MIN + MILK_PER_HOOP * landed.length);
    const average = [0, 1, 2].map(i => landed.reduce((sum, c) => sum + c[i], 0) / landed.length);
    return rgbToHex(base.map((v, i) => v + (average[i] - v) * strength));
  }

  return Object.freeze({
    SHOTS, FIELD, LAUNCH, LEVELS, PROMOS, PRIZES, WHIP_TIME,
    promoFor, prizeFor, cartTotals,
    powerAt, spoonDeg, spoonHead, launchVelocity, pointAt, landingX, bowlTarget,
    newHoop, stepHoop, mixMilk,
    newRound, press, release, cancel, tick,
  });
});
