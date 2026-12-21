/* Spoon Flick: the scene, the input and what happens around a round.
   The rules are in logic.js (window.HoopGame). This file runs after the page script and borrows its
   helpers: $, T, qtr, state, save, toast, count, renderCart, setFlavor, burst, F, o and ik. */
(() => {
  'use strict';
  const G = window.HoopGame;
  const pad = $('#gStage'), wrap = $('#gWrap'), result = $('#gResult'), hint = $('#gHint');
  if (!G || !pad || !wrap || !result || !hint) return;

  const FD = G.FIELD, NS = 'http://www.w3.org/2000/svg';
  const STEP = 1 / 120, MAX_FRAME = 0.05;
  const DOTS = 6, DOT_GAP = 0.07;
  const FLAG_X0 = 70, FLAG_GAP = 60, STRING_Y = 26, STRING_SAG = 72, STRING_W = FD.w + 20;
  const FLOAT_SLOTS = [[-34, 300], [-11, 298.5], [12, 299], [35, 300.5], [-23, 304.5], [1, 305], [24, 304.5], [44, 303]];
  const YUM_WORDS = ['yum!', 'plop!', 'nom nom!', 'crunch!'];
  const MOOD_TIME = 0.8, SQUASH_FADE = 4, POP_MS = 900;
  const CLICK_TAIL_MS = 700;     // a click this soon after a press is the end of that press, not a new one
  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // keep the game, drop the garnish
  const RESULT_GUARD_MS = 450;   // ignore clicks that were meant for the table when the card pops up
  const DROPS = 8, DROP_GRAVITY = 900, DROP_LIFE = 0.7;
  const EYE_Y = 328, EYE_REACH = 2.4;
  const WOBBLE = { size: 30, fade: 6, speed: 22, time: 1.2 };
  const FX_IDLE = Object.freeze({ squash: 0, mood: '', moodLeft: 0, drops: Object.freeze([]) });

  /* ---------- drawing ---------- */
  /** A shape printed twice: accent colour slightly off-register, then the inked fill on top. */
  const print = (shape, fill) => `<${shape} class="acc" transform="translate(4 3)"/><${shape} class="ink ${fill}"/>`;

  function svgEl(name, attrs) {
    const node = document.createElementNS(NS, name);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  }

  function flag(flavor, i) {
    const x = FLAG_X0 + i * FLAG_GAP, t = (x + 10) / STRING_W;
    const y = STRING_Y + STRING_SAG * t * (1 - t);
    const tilt = Math.atan(STRING_SAG * (1 - 2 * t) / STRING_W) * 180 / Math.PI;
    return `<g transform="translate(${x} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)})"><g class="g-flag" style="--c:${flavor.a}">`
      + '<path class="acc" d="M-14 0h28l-14 30z" transform="translate(3 2.5)"/><path class="ink fill" d="M-14 0h28l-14 30z"/>'
      + '<circle class="tip" cy="10" r="4"/><circle class="ring" cy="10" r="4.5"/><path class="ink line thin x" d="M-5 5l10 10M5 5l-10 10"/></g></g>';
  }

  const scene = flavors => `<svg class="g-svg" viewBox="0 0 ${FD.w} ${FD.h}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
<defs><pattern id="gCloth" width="28" height="28" patternUnits="userSpaceOnUse"><rect class="cream" width="28" height="28"/><rect class="ck" width="14" height="28"/><rect class="ck" width="28" height="14"/></pattern></defs>
<path class="ink line thin" d="M-10 ${STRING_Y}Q${FD.w / 2} ${STRING_Y + STRING_SAG / 2} ${FD.w + 10} ${STRING_Y}"/>${flavors.map(flag).join('')}
<path class="ink line thin" d="M508 150v16M500 158h16M36 150v12M30 156h12M246 120v10M241 125h10"/>
<rect x="-10" y="${FD.table}" width="${STRING_W}" height="70" fill="url(#gCloth)"/><path class="ink line" d="M-10 ${FD.table}q145-5 290 0t290-1"/>
<g>${'<circle class="g-dot" r="3.2"/>'.repeat(DOTS)}</g>
<g id="gBack"><ellipse class="g-shadow" cx="4" cy="${FD.table + 2}" rx="54" ry="5"/>${print(`ellipse cx="0" cy="${FD.rimY}" rx="66" ry="13"`, 'cream')}<ellipse class="g-milk" cx="0" cy="${FD.rimY + 1}" rx="56" ry="9"/><g id="gFloat"></g></g>
<g id="gSpoon">${print('rect x="-4.5" y="-98" width="9" height="104" rx="4.5"', 'metal')}${print('ellipse cx="0" cy="-116" rx="19" ry="24"', 'metal')}<ellipse class="ink line thin" cx="0" cy="-116" rx="11" ry="15"/></g>
${print(`path d="M${FD.pivotX - 28} ${FD.table}q2-26 28-26t28 26z"`, 'deep')}
<g id="gHoops"></g>
<g id="gFront">${print('path d="M-26 355h52l-4 8h-44z"', 'cream')}${print(`path d="M-66 ${FD.rimY}A66 13 0 0 0 66 ${FD.rimY}C64 332 46 357 28 357L-28 357C-46 357-64 332-66 ${FD.rimY}Z"`, 'cream')}
<ellipse class="g-blush" cx="-34" cy="337" rx="7" ry="4"/><ellipse class="g-blush" cx="34" cy="337" rx="7" ry="4"/>
<g id="gEyes" class="fi"><circle cx="-17" cy="${EYE_Y}" r="3.7"/><circle cx="17" cy="${EYE_Y}" r="3.7"/><circle class="g-glint" cx="-15.8" cy="${EYE_Y - 1.2}" r="1.2"/><circle class="g-glint" cx="18.2" cy="${EYE_Y - 1.2}" r="1.2"/></g>
<path class="ink line fy" d="M-22 330q5-7 10 0M12 330q5-7 10 0"/><path class="ink line mi" d="M-7 336q7 6 14 0"/><path class="ink my" d="M-9 334h18q-1 11-9 11t-9-11z"/><ellipse class="ink line mo" cx="0" cy="339" rx="3.4" ry="4"/></g>
<g id="gFx"></g></svg>`;

  /** A cereal hoop: flavor-coloured ring with an inked edge inside and out. */
  function hoopEl(color) {
    const node = svgEl('g', { class: 'g-hoop' });
    const mid = FD.hoopR - 3.5;
    node.append(
      svgEl('circle', { r: mid, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 9.5 }),
      svgEl('circle', { r: mid, fill: 'none', stroke: color, 'stroke-width': 6 }),
      svgEl('path', { class: 'g-shine', d: 'M-5.6 -5.6a8 8 0 0 1 5.6-2.4' }),
    );
    return node;
  }

  const doodle = (color, body) => `<svg class="doodle" viewBox="0 0 100 100" style="--c:${color};--cd:${color}" aria-hidden="true"><g>${body}</g></svg>`;

  const medalArt = color => doodle(color,
    o('b', 'path d="M36 56l-12 36 15-9 8 13 7-32z"') + o('b', 'path d="M64 56l12 36-15-9-8 13-7-32z"')
    + o('a', 'circle cx="50" cy="40" r="30"') + ik('circle cx="50" cy="40" r="22" stroke-dasharray="2 7"')
    + o('w', 'ellipse cx="50" cy="31" rx="8" ry="10.5"') + ik('path d="M50 42v15"'));

  const bowlArt = happy => doodle('var(--accent)',
    o('a', 'ellipse cx="50" cy="54" rx="38" ry="9"') + o('w', 'path d="M12 54a38 9 0 0 0 76 0q-2 36-38 36T12 54z"')
    + '<circle cx="38" cy="70" r="2.8"/><circle cx="62" cy="70" r="2.8"/>'
    + ik(happy ? 'path d="M43 76q7 7 14 0"' : 'path d="M44 80q6-5 12 0"')
    + (happy ? o('a', 'path fill-rule="evenodd" d="M30 12a11 11 0 1 0 .1 0zM30 18a5 5 0 1 1-.1 0z"') + ik('path d="M62 14v12M56 20h12"') : ik('path d="M22 24q8-8 16 0M62 20q8-8 16 0"')));

  /* ---------- state ---------- */
  let round = G.newRound();
  let flavors = [];
  let ui = null;        // element references of the current scene
  let fx = FX_IDLE;     // cosmetics that the rules do not care about
  let hoopNode = null;
  let raf = 0, last = 0, carry = 0;
  let resultShownAt = 0, lastInputAt = 0;

  /** All eight flavors, starting with the one the page is tinted in right now. */
  function flavorOrder() {
    const start = Math.max(0, F.findIndex(f => f.id === state.flavor));
    return [...F.slice(start), ...F.slice(0, start)];
  }

  const landedColors = s => flavors.filter((_, i) => s.results[i]).map(f => f.a);
  const wobble = since => since > WOBBLE.time ? 0 : WOBBLE.size * Math.exp(-WOBBLE.fade * since) * Math.sin(WOBBLE.speed * since);

  function spoonAngle(s) {
    if (s.phase === 'charge') return G.spoonDeg(s.power);
    if (s.phase === 'whip') return FD.restDeg + (G.spoonDeg(s.power) - FD.restDeg) * (s.timer / G.WHIP_TIME);
    return s.launchedAt < 0 ? FD.restDeg : FD.restDeg + wobble(s.clock - s.launchedAt);
  }

  /* ---------- painting ---------- */
  function paint() {
    const s = round, charging = s.phase === 'charge', deg = spoonAngle(s);
    ui.spoon.setAttribute('transform', `translate(${FD.pivotX} ${FD.pivotY}) rotate(${deg.toFixed(2)})`);
    ui.svg.classList.toggle('is-charging', charging);
    wrap.classList.toggle('is-charging', charging);
    if (charging) {
      ui.dots.forEach((dot, i) => {
        const p = G.pointAt(s.power, (i + 1) * DOT_GAP);
        dot.setAttribute('cx', p.x.toFixed(1));
        dot.setAttribute('cy', p.y.toFixed(1));
      });
    }
    const breathe = CALM ? 1 : 1 + 0.012 * Math.sin(s.clock * 3), squash = CALM ? 0 : fx.squash;
    const bowl = `translate(${s.bowlX.toFixed(1)} ${FD.table}) scale(${(1 + 0.1 * squash).toFixed(3)} ${(breathe - 0.12 * squash).toFixed(3)}) translate(0 ${-FD.table})`;
    ui.back.setAttribute('transform', bowl);
    ui.front.setAttribute('transform', bowl);
    ui.front.classList.toggle('is-yum', fx.mood === 'yum');
    ui.front.classList.toggle('is-oops', fx.mood === 'oops');
    const at = s.hoop || G.spoonHead(deg);
    hoopNode.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${((at.x - G.LAUNCH.x) * 1.5).toFixed(0)})`);
    const dx = at.x - s.bowlX, dy = at.y - EYE_Y, far = Math.hypot(dx, dy) || 1;
    ui.eyes.setAttribute('transform', `translate(${(dx / far * EYE_REACH).toFixed(2)} ${(dy / far * EYE_REACH * 0.7).toFixed(2)})`);
    fx.drops.forEach(drop => {
      drop.node.setAttribute('cx', drop.x.toFixed(1));
      drop.node.setAttribute('cy', drop.y.toFixed(1));
    });
  }

  function stepFx(f, dt) {
    const moved = f.drops.map(d => ({ ...d, x: d.x + d.vx * dt, y: d.y + d.vy * dt, vy: d.vy + DROP_GRAVITY * dt, left: d.left - dt }));
    moved.filter(d => d.left <= 0).forEach(d => d.node.remove());
    const moodLeft = Math.max(0, f.moodLeft - dt);
    return { squash: Math.max(0, f.squash - dt * SQUASH_FADE), mood: moodLeft ? f.mood : '', moodLeft, drops: moved.filter(d => d.left > 0) };
  }

  const splash = x => Array.from({ length: CALM ? 0 : DROPS }, () => {
    const node = svgEl('circle', { class: 'g-drop', r: (2.4 + Math.random() * 2.6).toFixed(1) });
    ui.fxLayer.append(node);
    return { node, x: x + (Math.random() - 0.5) * 30, y: FD.rimY, vx: (Math.random() - 0.5) * 260, vy: -(170 + Math.random() * 190), left: DROP_LIFE };
  });

  function popWord(word, x, y) {
    const node = svgEl('text', { class: 'g-pop', x: Math.round(x), y: Math.round(y) });
    node.textContent = word;
    ui.fxLayer.append(node);
    qtr();
    setTimeout(() => node.remove(), POP_MS);
  }

  function addFloater(color, slot) {
    const [cx, cy] = FLOAT_SLOTS[slot % FLOAT_SLOTS.length];
    const ring = width => ({ cx, cy, rx: 8, ry: 3.3, fill: 'none', 'stroke-width': width });
    ui.float.append(svgEl('ellipse', { ...ring(5.6), stroke: 'var(--ink)' }), svgEl('ellipse', { ...ring(3.2), stroke: color }));
  }

  const showScore = () => { $('#gScore').textContent = `${round.score} / ${G.SHOTS}`; };

  /** Put the next flavor on the spoon and tint the page to match. */
  function loadHoop() {
    const flavor = flavors[round.shot];
    hoopNode?.remove();
    hoopNode = hoopEl(flavor.a);
    ui.hoops.append(hoopNode);
    ui.flags.forEach((el, i) => el.classList.toggle('now', i === round.shot));
    $('#gNext').textContent = flavor.name;
    setFlavor(flavor.id, true);
    showScore();
  }

  /* ---------- what the scene does when the rules report something ---------- */
  const REACT = {
    launch() { hint.hidden = true; },
    catch(s) {
      const shot = s.results.length - 1;
      ui.flags[shot].classList.add('hit');
      hoopNode.classList.add('sunk');
      addFloater(flavors[shot].a, s.score - 1);
      ui.svg.style.setProperty('--g-milk', G.mixMilk(landedColors(s)));
      fx = { ...fx, squash: 1, mood: 'yum', moodLeft: MOOD_TIME, drops: [...fx.drops, ...splash(s.hoop.x)] };
      popWord(YUM_WORDS[(s.score - 1) % YUM_WORDS.length], s.bowlX, FD.rimY - 30);
      showScore();
    },
    rim(s) {
      fx = { ...fx, squash: 0.5 };
      popWord('tink!', s.hoop.x, FD.rimY - 26);
    },
    miss(s) {
      ui.flags[s.results.length - 1].classList.add('miss');
      hoopNode.classList.add('spent');
      fx = { ...fx, mood: 'oops', moodLeft: MOOD_TIME };
      popWord('oops!', Math.min(FD.w - 50, Math.max(50, s.hoop.x)), FD.table - 34);
    },
    load() { loadHoop(); },
    done(s) { showResult(s); },
  };

  /* ---------- result and prize ---------- */
  function showResult(s) {
    const prize = G.prizeFor(s.score), best = Math.max(Number(state.best) || 0, s.score);
    state.best = best;
    save();
    ui.flags.forEach(el => el.classList.remove('now'));
    result.innerHTML = `<div class="g-card" role="dialog" aria-labelledby="gTitle" aria-describedby="gTally" tabindex="-1"><div class="g-art boil">${prize ? medalArt(prize.color) : bowlArt(false)}</div>`
      + `<h2 class="g-title" id="gTitle">${prize ? prize.title : 'The bowl is still hungry.'}</h2>`
      + `<p class="g-tally" id="gTally"><span>In the bowl</span><b>${s.score} / ${G.SHOTS}</b><span>·</span><span>Best</span><b>${best} / ${G.SHOTS}</b></p>`
      + (prize ? `<div class="g-ticket"><span class="sample">Your prize</span><b>${prize.desc}</b><code>${prize.code}</code></div>` : '<p class="g-nudge">Land three or more to win a prize. One more go?</p>')
      + `<div class="g-actions">${prize ? `<button class="btn sm" data-g-use="${prize.code}">Use my prize</button>` : ''}<button class="btn sm${prize ? ' ghost' : ''}" data-g-again>Play again</button></div></div>`;
    result.hidden = false;
    resultShownAt = performance.now();
    wrap.classList.add('is-done');
    qtr();
    pad.inert = true;
    result.firstElementChild.focus({ preventScroll: true });
    if (prize && !CALM) {
      const box = pad.getBoundingClientRect();
      burst(box.left + box.width / 2, box.top + box.height * 0.35);
    }
  }

  /** Put the prize code into the cart, the same way typing it there would. */
  function usePrize(code) {
    const promo = G.promoFor(code);
    if (!promo) return;
    state.promo = promo.code;
    renderCart();
    save();
    const hasItems = count() > 0;
    toast(T(hasItems ? 'Prize added to your cart' : 'Prize saved. Add a bag and it is applied in your cart.'));
    location.hash = hasItems ? 'cart' : 'shop';
  }

  function build() {
    flavors = flavorOrder();
    pad.innerHTML = scene(flavors);
    const q = sel => pad.querySelector(sel);
    ui = {
      svg: q('svg'), back: q('#gBack'), front: q('#gFront'), spoon: q('#gSpoon'), hoops: q('#gHoops'),
      float: q('#gFloat'), eyes: q('#gEyes'), fxLayer: q('#gFx'),
      dots: [...pad.querySelectorAll('.g-dot')], flags: [...pad.querySelectorAll('.g-flag')],
    };
    fx = FX_IDLE;
    hoopNode = null;
    loadHoop();
    paint();
  }

  function restart() {
    round = G.newRound();
    result.hidden = true;
    result.replaceChildren();
    wrap.classList.remove('is-done');
    build();
    pad.inert = false;
    pad.focus({ preventScroll: true });
  }

  /* ---------- loop ---------- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(MAX_FRAME, Math.max(0, (now - last) / 1000));
    last = now;
    const happened = [];
    let budget = carry + dt;
    while (budget >= STEP) {
      round = G.tick(round, STEP);
      happened.push(...round.events.map(event => [event, round]));
      budget -= STEP;
    }
    carry = budget;
    happened.forEach(([event, at]) => REACT[event]?.(at));
    fx = stepFx(fx, dt);
    paint();
  }

  /** Only run while the game is on screen. */
  function sync() {
    const playing = location.hash === '#play' && !document.hidden;
    if (playing && !raf) {
      last = performance.now();
      carry = 0;
      raf = requestAnimationFrame(frame);
    } else if (!playing && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      round = G.cancel(round);
      paint();
    }
  }

  /* ---------- input: press and hold anywhere on the stage, or hold space ---------- */
  const isFlickKey = e => e.key === ' ' || e.key === 'Enter';
  const touched = () => { lastInputAt = performance.now(); };
  pad.addEventListener('pointerdown', e => {
    if (e.button) return;
    touched();
    round = G.press(round);
  });
  // Listen on the window so a release still counts when the pointer has wandered off the stage.
  addEventListener('pointerup', () => {
    touched();
    round = G.release(round);
  });
  addEventListener('pointercancel', () => { round = G.cancel(round); });
  pad.addEventListener('blur', () => { round = G.cancel(round); });
  pad.addEventListener('keydown', e => {
    if (!isFlickKey(e)) return;
    e.preventDefault();
    touched();
    if (!e.repeat) round = G.press(round);
  });
  pad.addEventListener('keyup', e => {
    if (!isFlickKey(e)) return;
    touched();
    round = G.release(round);
  });
  // Screen readers, switches and voice control send a bare click with no hold: one click starts the
  // bend, the next one flicks.
  pad.addEventListener('click', () => {
    if (performance.now() - lastInputAt < CLICK_TAIL_MS) return;
    round = round.phase === 'charge' ? G.release(round) : G.press(round);
  });
  pad.addEventListener('contextmenu', e => e.preventDefault());
  result.addEventListener('click', e => {
    if (performance.now() - resultShownAt < RESULT_GUARD_MS) return;
    const use = e.target.closest('[data-g-use]');
    if (use) usePrize(use.dataset.gUse);
    else if (e.target.closest('[data-g-again]')) restart();
  });

  /* ---------- boot ---------- */
  $('#gLadder').innerHTML = [...G.PRIZES].reverse().map(p => `<li style="--c:${p.color}"><i></i><b>${p.min}+</b><span>${p.short}</span></li>`).join('');
  const teaserArt = $('#gTeaserArt');
  if (teaserArt) teaserArt.innerHTML = bowlArt(true);
  build();
  qtr();
  addEventListener('hashchange', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
})();
