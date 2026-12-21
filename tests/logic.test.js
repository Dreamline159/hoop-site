// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game/logic.js');

const CFG = { subRate: 0.15, free: 35, ship: 3.9 };
const near = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `${actual} is not close to ${expected}`);
const STEP = 1 / 120;

/** Fly one hoop to the end against a bowl that stays at bowlX. */
function fly(power, bowlX, maxSteps = 2400) {
  let hoop = G.newHoop(power);
  const events = [];
  for (let i = 0; i < maxSteps && hoop.state === 'fly'; i++) {
    hoop = G.stepHoop(hoop, STEP, bowlX);
    if (hoop.event) events.push(hoop.event);
  }
  return { hoop, events };
}

/** Power that makes the hoop come down on targetX (landingX is monotonic, so bisect). */
function powerFor(targetX) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (G.landingX(mid) < targetX) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

test('promoFor ignores case and surrounding spaces', () => {
  // Arrange / Act
  const promo = G.promoFor('  hoop10 ');
  // Assert
  assert.equal(promo.code, 'HOOP10');
  near(promo.pct, 0.10);
  assert.equal(promo.ship, false);
});

test('promoFor returns null for unknown, empty and inherited keys', () => {
  for (const code of ['', '   ', 'NOPE', null, undefined, 'constructor', '__proto__', 'toString', 42]) {
    assert.equal(G.promoFor(code), null, `code ${String(code)}`);
  }
});

test('prizeFor gives nothing below three hoops', () => {
  for (const score of [0, 1, 2]) assert.equal(G.prizeFor(score), null);
});

test('prizeFor maps scores to bronze, silver and gold tiers', () => {
  assert.equal(G.prizeFor(3).tier, 'bronze');
  assert.equal(G.prizeFor(4).tier, 'bronze');
  assert.equal(G.prizeFor(5).tier, 'silver');
  assert.equal(G.prizeFor(6).tier, 'silver');
  assert.equal(G.prizeFor(7).tier, 'gold');
  assert.equal(G.prizeFor(G.SHOTS).tier, 'gold');
});

test('prizeFor rejects values that are not a score', () => {
  for (const score of [NaN, undefined, null, 'lots', -1, Infinity]) assert.equal(G.prizeFor(score), null, String(score));
});

test('every prize code is a promo the cart understands, and better prizes need more hoops', () => {
  const mins = G.PRIZES.map(p => p.min);
  assert.deepEqual([...mins].sort((a, b) => b - a), mins, 'prizes are listed best first');
  for (const prize of G.PRIZES) {
    const promo = G.promoFor(prize.code);
    assert.ok(promo, prize.code);
    assert.ok(promo.pct > 0 || promo.ship, `${prize.code} gives something`);
    assert.ok(prize.min <= G.SHOTS);
  }
});

test('cartTotals without a promo charges shipping below the free threshold', () => {
  const t = G.cartTotals(23.7, false, '', CFG);
  assert.equal(t.promo, null);
  near(t.dSub, 0);
  near(t.dPromo, 0);
  near(t.ship, 3.9);
  near(t.total, 27.6);
});

test('cartTotals applies the subscription first, then the promo percentage', () => {
  const t = G.cartTotals(100, true, 'hoop10', CFG);
  near(t.dSub, 15);
  near(t.dPromo, 8.5);
  near(t.after, 76.5);
  near(t.ship, 0);
  near(t.total, 76.5);
});

test('cartTotals keeps shipping when a discount drops the order under the threshold', () => {
  const t = G.cartTotals(36, false, 'CRUNCH12', CFG);
  near(t.after, 31.68);
  near(t.ship, 3.9);
});

test('cartTotals gives free shipping for the bronze prize without discounting', () => {
  const t = G.cartTotals(7.9, false, 'MILKRUN', CFG);
  near(t.dPromo, 0);
  near(t.ship, 0);
  near(t.total, 7.9);
});

test('cartTotals gives the gold prize both the discount and free shipping', () => {
  const t = G.cartTotals(20, false, 'GOLDENSPOON', CFG);
  near(t.dPromo, 3);
  near(t.ship, 0);
  near(t.total, 17);
});

test('cartTotals treats an unknown code like no code', () => {
  assert.deepEqual(G.cartTotals(50, false, 'FREEFOOD', CFG), G.cartTotals(50, false, '', CFG));
});

test('powerAt swings from 0 up to 1 and back', () => {
  const T = G.FIELD.chargeTime;
  near(G.powerAt(0), 0);
  near(G.powerAt(T / 2), 0.5);
  near(G.powerAt(T), 1);
  near(G.powerAt(T * 1.5), 0.5);
  near(G.powerAt(T * 2), 0, 1e-9);
  near(G.powerAt(-3), 0);
  for (let t = 0; t < 10; t += 0.037) {
    const p = G.powerAt(t);
    assert.ok(p >= 0 && p <= 1, `power ${p} at ${t}`);
  }
});

test('the spoon rests leaning forward and bends back as power grows', () => {
  assert.equal(G.spoonDeg(0), G.FIELD.restDeg);
  assert.equal(G.spoonDeg(1), G.FIELD.restDeg - G.FIELD.bendDeg);
  assert.equal(G.spoonDeg(7), G.spoonDeg(1), 'power is clamped');
  const head = G.spoonHead(G.FIELD.restDeg);
  near(head.x, G.LAUNCH.x);
  near(head.y, G.LAUNCH.y);
  assert.ok(G.spoonHead(G.spoonDeg(1)).x > 0, 'fully bent spoon stays on screen');
});

test('pointAt starts at the spoon and follows a rising then falling arc', () => {
  const start = G.pointAt(0.5, 0);
  near(start.x, G.LAUNCH.x);
  near(start.y, G.LAUNCH.y);
  assert.ok(G.pointAt(0.5, 0.2).y < start.y, 'goes up first');
  assert.ok(G.pointAt(0.5, 0.2).x > start.x, 'moves toward the bowl');
  assert.ok(G.pointAt(0.5, 3).y > start.y, 'comes back down');
});

test('more power always lands further away', () => {
  let previous = -Infinity;
  for (let p = 0; p <= 1.0001; p += 0.05) {
    const x = G.landingX(p);
    assert.ok(x > previous, `landingX(${p})`);
    previous = x;
  }
});

test('the bowl stays on the table and can always be reached', () => {
  const nearest = G.landingX(0), farthest = G.landingX(1);
  for (let shot = 0; shot < G.SHOTS; shot++) {
    for (let t = 0; t < 30; t += 0.05) {
      const x = G.bowlTarget(shot, t);
      assert.ok(x - G.FIELD.rim > G.LAUNCH.x + 40, `shot ${shot}: bowl keeps clear of the spoon`);
      assert.ok(x + G.FIELD.rim < G.FIELD.w, `shot ${shot}: bowl stays on screen`);
      assert.ok(x >= nearest && x <= farthest, `shot ${shot}: bowl centre ${x} is within reach`);
    }
  }
});

test('the first two bowls stand still and later ones move', () => {
  assert.equal(G.bowlTarget(0, 0.3), G.bowlTarget(0, 2.9));
  assert.equal(G.bowlTarget(1, 0.3), G.bowlTarget(1, 2.9));
  assert.notEqual(G.bowlTarget(0, 0), G.bowlTarget(1, 0));
  assert.notEqual(G.bowlTarget(5, 0.3), G.bowlTarget(5, 1.1));
  assert.equal(G.bowlTarget(99, 1), G.bowlTarget(G.SHOTS - 1, 1), 'shot index is clamped');
  assert.equal(G.bowlTarget(-4, 1), G.bowlTarget(0, 1));
});

test('a well-aimed hoop is caught', () => {
  const bowlX = 400;
  const { hoop, events } = fly(powerFor(bowlX), bowlX);
  assert.equal(hoop.state, 'in');
  assert.deepEqual(events, ['catch']);
  assert.equal(hoop.y, G.FIELD.rimY);
});

test('a hoop that falls short ends on the table as a miss', () => {
  const { hoop, events } = fly(0, 470);
  assert.equal(hoop.state, 'miss');
  assert.equal(events.at(-1), 'miss');
  assert.ok(events.includes('bounce'), 'it bounces on the table first');
  near(hoop.y, G.FIELD.table - G.FIELD.hoopR);
});

test('a hoop that clips the outer rim bounces away', () => {
  const bowlX = 380, offset = G.FIELD.rim - 3;
  const { hoop, events } = fly(powerFor(bowlX + offset), bowlX);
  assert.equal(events[0], 'rim');
  assert.equal(hoop.state, 'miss');
});

test('a hoop that kisses the inner rim can still drop in', () => {
  const bowlX = 380, offset = G.FIELD.open + 3;
  const { hoop, events } = fly(powerFor(bowlX - offset), bowlX);
  assert.equal(events[0], 'rim');
  assert.equal(hoop.state, 'in');
});

test('every flight ends, whatever the power and bowl position', () => {
  for (let p = 0; p <= 1; p += 0.02) {
    for (const bowlX of [300, 340, 385, 430, 470]) {
      const { hoop } = fly(p, bowlX);
      assert.notEqual(hoop.state, 'fly', `power ${p}, bowl ${bowlX}`);
    }
  }
});

test('stepHoop never mutates the hoop it is given', () => {
  const hoop = Object.freeze(G.newHoop(0.6));
  const next = G.stepHoop(hoop, STEP, 400);
  assert.notEqual(next, hoop);
  assert.ok(next.x > hoop.x);
  const landed = Object.freeze({ ...hoop, state: 'in' });
  assert.equal(G.stepHoop(landed, STEP, 400), landed, 'finished hoops are returned as they are');
});

test('mixMilk starts creamy and takes on the colour of landed flavors', () => {
  assert.equal(G.mixMilk([]), '#fffdf6');
  assert.equal(G.mixMilk(undefined), '#fffdf6');
  const pink = G.mixMilk(['#E8496D']);
  assert.match(pink, /^#[0-9a-f]{6}$/);
  assert.notEqual(pink, '#fffdf6');
  const [r, g, b] = [1, 3, 5].map(i => parseInt(pink.slice(i, i + 2), 16));
  assert.ok(r > g && r > b, 'strawberry milk leans pink');
  const deeper = G.mixMilk(['#E8496D', '#E8496D', '#E8496D', '#E8496D']);
  assert.ok(parseInt(deeper.slice(3, 5), 16) < g, 'more hoops, stronger colour');
  assert.equal(G.mixMilk(['not-a-colour']), '#fffdf6');
});

/* ---------- round flow ---------- */

const holdFor = power => power * G.FIELD.chargeTime;

/** Let `seconds` of game time pass. */
function run(round, seconds) {
  const events = [];
  for (let t = 0; t < seconds; t += STEP) {
    round = G.tick(round, STEP);
    events.push(...round.events);
  }
  return { round, events };
}

/** Hold, release and wait until the hoop has landed somewhere. */
function shoot(round, aimX) {
  round = run(G.press(round), holdFor(powerFor(aimX))).round;
  round = G.release(round);
  const events = [];
  for (let i = 0; i < 3000 && (round.phase === 'whip' || round.phase === 'fly'); i++) {
    round = G.tick(round, STEP);
    events.push(...round.events);
  }
  return { round, events };
}

test('a new round is ready for the first hoop', () => {
  const round = G.newRound();
  assert.equal(round.phase, 'ready');
  assert.equal(round.shot, 0);
  assert.equal(round.score, 0);
  assert.deepEqual(round.results, []);
  assert.equal(round.bowlX, G.bowlTarget(0, 0));
});

test('pressing starts the charge and power follows the hold', () => {
  const { round } = run(G.press(G.newRound()), G.FIELD.chargeTime / 2);
  assert.equal(round.phase, 'charge');
  near(round.power, 0.5, 0.02);
});

test('a quick tap does not waste a hoop', () => {
  const tapped = G.release(run(G.press(G.newRound()), 0.03).round);
  assert.equal(tapped.phase, 'ready');
  assert.equal(tapped.shot, 0);
  assert.equal(tapped.power, 0);
});

test('cancel puts a charging spoon back to rest and leaves other phases alone', () => {
  const charging = run(G.press(G.newRound()), 0.4).round;
  assert.equal(G.cancel(charging).phase, 'ready');
  const ready = G.newRound();
  assert.equal(G.cancel(ready), ready);
  assert.equal(G.release(ready), ready);
});

test('a well-timed flick scores and announces launch and catch', () => {
  const start = G.newRound();
  const { round, events } = shoot(start, start.bowlX);
  assert.deepEqual(events, ['launch', 'catch']);
  assert.equal(round.phase, 'settle');
  assert.equal(round.score, 1);
  assert.deepEqual(round.results, [true]);
  assert.ok(round.launchedAt > 0);
});

test('a miss is recorded without scoring', () => {
  const { round, events } = shoot(G.newRound(), G.landingX(1));
  assert.equal(events.at(-1), 'miss');
  assert.equal(round.score, 0);
  assert.deepEqual(round.results, [false]);
});

test('after a shot settles the next hoop is loaded and the bowl slides to its new spot', () => {
  const start = G.newRound();
  const shot = shoot(start, start.bowlX).round;
  const { round, events } = run(shot, 3);
  assert.deepEqual(events, ['load']);
  assert.equal(round.phase, 'ready');
  assert.equal(round.shot, 1);
  assert.equal(round.hoop, null);
  near(round.bowlX, G.bowlTarget(1, 0), 0.5);
});

test('presses are ignored while a hoop is in the air', () => {
  let round = G.release(run(G.press(G.newRound()), 0.5).round);
  round = run(round, 0.2).round;
  assert.equal(round.phase, 'fly');
  assert.equal(G.press(round), round);
  assert.equal(G.release(round), round);
});

test('eight hoops end the round and nothing happens afterwards', () => {
  let round = G.newRound();
  const all = [];
  for (let i = 0; i < G.SHOTS; i++) {
    const aim = i < 2 ? round.bowlX : G.landingX(1);
    const shot = shoot(round, aim);
    const rest = run(shot.round, 2);
    all.push(...shot.events, ...rest.events);
    round = rest.round;
  }
  assert.equal(round.phase, 'done');
  assert.equal(round.results.length, G.SHOTS);
  assert.equal(round.score, 2);
  assert.equal(all.filter(e => e === 'done').length, 1);
  assert.equal(all.filter(e => e === 'load').length, G.SHOTS - 1);
  assert.equal(G.press(round), round);
  assert.equal(run(round, 1).round.phase, 'done');
  assert.equal(G.prizeFor(round.score), null);
});

test('round states are frozen snapshots, never edited in place', () => {
  const start = G.newRound();
  const charging = G.press(start);
  const ticked = G.tick(charging, STEP);
  for (const s of [start, charging, ticked]) assert.ok(Object.isFrozen(s) && Object.isFrozen(s.results));
  assert.equal(start.phase, 'ready');
  assert.equal(charging.held, 0);
  assert.ok(ticked.held > 0);
});
