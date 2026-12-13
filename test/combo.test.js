import test from 'node:test';
import assert from 'node:assert/strict';
import balance from '../src/data/balance.json' with { type: 'json' };
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import resourceList from '../src/data/resources.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Battle } from '../src/game/battle.js';
import { moveLength, startMove } from '../src/game/moves.js';
import { matchCombo } from '../src/game/comboMatcher.js';

const { swordsman, witch } = fighterData;
const NONE = makeCommand();
const GUARD = makeCommand({ held: ['block'] });
const KEYS = { L: 'light', H: 'heavy', V: 'special', C: 'block' };

function setup(player, distance = 1, opponent = swordsman) {
  const battle = new Battle(player, opponent);
  const [a, b] = battle.fighters;
  a.reset(-distance / 2, 1);
  b.reset(distance / 2, -1);
  return { battle, a, b };
}

// script: { 프레임: '누를 키' }. 'back+H'처럼 방향을 함께 쓸 수 있다 (왼쪽 캐릭터 기준).
function play(battle, script, frames, right = NONE) {
  const events = [];
  const moves = [];
  const [a] = battle.fighters;
  for (let i = 0; i < frames; i++) {
    let command = NONE;
    if (script[i]) {
      const [direction, key] = script[i].includes('+') ? script[i].split('+') : [null, script[i]];
      const held = direction ? [direction === 'fwd' ? 'right' : 'left'] : [];
      command = makeCommand({ held, pressed: [KEYS[key]] });
    }
    const before = a.actionId;
    battle.step([command, typeof right === 'function' ? right(i) : right]);
    events.push(...battle.events);
    if (a.actionId !== before && a.move) moves.push(a.moveId);
  }
  return { events, moves };
}

const hits = (events) => events.filter((e) => e.type === 'hit');

test('콤보 표: 완성이 우선이고, 방향이 맞지 않으면 완성되지 않는다', () => {
  const light = { button: 'light', direction: null };
  const heavy = (direction = null) => ({ button: 'heavy', direction });
  const { combos } = swordsman;
  assert.equal(matchCombo(combos, [light, heavy('back')]).combo.move, 'sword_thrust_combo');
  assert.equal(matchCombo(combos, [light, heavy()]).combo, null);
  assert.equal(matchCombo(combos, [light, heavy(), heavy()]).combo.move, 'sword_lhh');
  assert.equal(matchCombo(combos, [heavy(), light]), null);
  assert.equal(matchCombo(combos, [{ button: 'parry' }, heavy()]), null);
  assert.equal(matchCombo(combos, [{ button: 'parry' }, heavy('fwd')]).combo.move, 'parry_throw');
});

const COMBOS = [
  [swordsman, 'sword_lll', { 0: 'L', 12: 'L', 24: 'L' }, ['light', 'light']],
  [swordsman, 'sword_lhh', { 0: 'L', 12: 'H', 30: 'H' }, ['light', 'heavy']],
  [swordsman, 'sword_hhh', { 0: 'H', 20: 'H', 42: 'H' }, ['heavy', 'heavy']],
  [swordsman, 'sword_thrust_combo', { 0: 'L', 12: 'back+H' }, ['light']],
  [witch, 'witch_lll', { 0: 'L', 14: 'L', 28: 'L' }, ['light', 'light']],
  [witch, 'witch_lhh', { 0: 'L', 14: 'H', 36: 'H' }, ['light', 'heavy']],
];
for (const [player, move, script, steps] of COMBOS) {
  for (const distance of player === witch ? [1, 2, 3] : [0.8, 1.2, 1.5]) {
    test(`${player.name} ${move}: ${distance}m에서 전부 이어져 맞고 상대가 쓰러진다`, () => {
      const { battle, b } = setup(player, distance);
      // 상대는 첫 타를 맞은 뒤 움직일 수 있게 되는 즉시 막는다. 끝까지 맞으면 진짜 콤보다.
      const guard = () => (b.health < b.maxHealth ? GUARD : NONE);
      const { events, moves } = play(battle, script, 130, guard);
      assert.deepEqual(moves, [...steps, move]);
      assert.equal(events.filter((e) => e.type === 'block').length, 0);
      const last = hits(events).at(-1);
      assert.equal(last.hit.knockdown, true);
      const total = hits(events).reduce((sum, e) => sum + e.damage, 0);
      assert.equal(b.health, b.maxHealth - total);
    });
  }
}

test('빠르게 연타해도 누른 순서대로 콤보가 나간다', () => {
  const { battle } = setup(swordsman);
  const { moves } = play(battle, { 0: 'L', 3: 'H', 6: 'H' }, 80);
  assert.deepEqual(moves, ['light', 'heavy', 'sword_lhh']);
});

test('입력이 늦으면 콤보가 끊기고 처음부터 다시 시작한다', () => {
  const limit = swordsman.moves.light.startup + balance.comboWindowFrames;
  for (const [gap, inputs] of [[limit, 2], [limit + 1, 1]]) {
    const { battle, a } = setup(swordsman, 4);
    play(battle, { 0: 'L', [gap]: 'L' }, gap + 1);
    assert.equal(a.chain.inputs.length, inputs);
  }
});

test('첫 타가 막히면 콤보가 끊긴다', () => {
  const { battle, b } = setup(swordsman);
  const { moves } = play(battle, { 0: 'L', 8: 'L', 24: 'L' }, 90, GUARD);
  assert.ok(!moves.includes('sword_lll'));
  assert.ok(b.health > b.maxHealth - 40);
});

test('콤보로 이어지지 않는 기본 공격 반복은 두 번째를 맞지 않을 수 있다', () => {
  for (const [player, key] of [[swordsman, 'L'], [swordsman, 'H'], [witch, 'L'], [witch, 'H']]) {
    // 콤보 입력 시간이 지났고 경직도 끝난 가장 빠른 시점에 다시 누른다.
    const move = player.moves[KEYS[key]];
    const gap = Math.max(moveLength(move), move.startup + balance.comboWindowFrames + 1);
    const { battle, b } = setup(player);
    const guard = () => (b.health < b.maxHealth ? GUARD : NONE);
    const { events, moves } = play(battle, { 0: key, [gap]: key }, gap * 2 + 10, guard);
    assert.deepEqual(moves.map((id) => id === KEYS[key]), [true, true]);
    assert.equal(hits(events).length, 1, `${player.name} ${key}`);
  }
});

for (const [key, button, move] of [['L', 'light', 'witch_charge_light'], ['H', 'heavy', 'witch_charge_heavy']]) {
  test(`위치 ${button} 유지: 다 모으면 강화 기술, 일찍 떼면 기본 공격`, () => {
    const { charge } = witch.combos.find((combo) => combo.move === move);
    const hold = (frames) => {
      const { battle, a, b } = setup(witch, 1.5);
      const states = new Set();
      battle.step([makeCommand({ held: [button], pressed: [button] }), NONE]);
      for (let i = 1; i < 110; i++) {
        battle.step([i < frames ? makeCommand({ held: [button] }) : NONE, NONE]);
        states.add(a.state === 'attack' ? a.move : a.state);
      }
      return { states, damage: b.maxHealth - b.health };
    };
    const full = hold(balance.holdFrames + charge + 5);
    assert.ok(full.states.has('charge') && full.states.has(witch.moves[move]));
    const released = hold(balance.holdFrames + 8);
    assert.ok(released.states.has('charge') && !released.states.has(witch.moves[move]));
    assert.ok(released.damage > 0 && released.damage < full.damage);
    assert.ok(!hold(balance.holdFrames - 2).states.has('charge'));
  });
}

test('위치 약공격과 약 약 약은 멀리서도 마법탄으로 맞는다', () => {
  for (const distance of [1, 3, 5]) {
    const { battle } = setup(witch, distance);
    const { events } = play(battle, { 0: 'L' }, 60);
    assert.deepEqual(events.map((e) => e.type).slice(0, 2), ['spawn', 'hit'], `${distance}m`);
  }
  const { battle } = setup(witch, 3);
  const { events } = play(battle, { 0: 'L', 14: 'L', 28: 'L' }, 120);
  assert.equal(hits(events).length, 5); // 약공격 두 발 + 마무리 세 발
});

test('위치 약 약 약은 멀리서 쏘거나 막히면 이어지지 않아 상대가 대응할 수 있다', () => {
  const script = { 0: 'L', 14: 'L', 28: 'L' };
  // 멀리서 첫 탄을 맞아도 다음 탄은 막을 수 있다.
  const far = setup(witch, 4.5);
  const guard = () => (far.b.health < far.b.maxHealth ? GUARD : NONE);
  assert.equal(hits(play(far.battle, script, 130, guard).events).length, 1);
  // 막히면 남은 탄이 연달아 나오지 않는다.
  const blocked = setup(witch, 2);
  const { events, moves } = play(blocked.battle, { 0: 'L', 14: 'L' }, 30, () => GUARD);
  assert.deepEqual(events.filter((e) => ['spawn', 'block', 'hit'].includes(e.type)).map((e) => e.type), ['spawn', 'block']);
  assert.deepEqual(moves, ['light']);
});

test('위치 강 유지는 얼음 두 개 길이(약 5m)까지 닿는다', () => {
  const hold = makeCommand({ held: ['heavy'] });
  for (const [distance, expected] of [[1, true], [3, true], [5, true], [6, false]]) {
    const { battle, b } = setup(witch, distance);
    battle.step([makeCommand({ held: ['heavy'], pressed: ['heavy'] }), NONE]);
    for (let i = 0; i < 90; i++) battle.step([hold, NONE]);
    assert.equal(b.health < b.maxHealth, expected, `${distance}m`);
  }
});

test('위치의 직선 투사체는 모두 강 유지(얼음 두 개)와 같은 거리까지만 닿는다', () => {
  const { x, w } = witch.moves.witch_charge_heavy.hitbox;
  const reach = x + w / 2;
  const straight = Object.keys(witch.moves).filter((id) =>
    witch.moves[id].spawns?.some((s) => !witch.projectiles[s.id].fall),
  );
  assert.deepEqual(straight.sort(), ['heavy', 'light', 'parry_throw', 'witch_charge_light', 'witch_lll']);
  for (const move of straight) {
    for (const [gap, expected] of [[-0.1, true], [0.1, false]]) {
      const { battle, a, b } = setup(witch, reach + swordsman.hurtbox.w / 2 + gap);
      startMove(a, move);
      play(battle, {}, 120);
      assert.equal(b.health < b.maxHealth, expected, `${move} ${gap}`);
    }
  }
});

// b가 공격하고, a는 공격이 닿기 early 프레임 전에 막기를 누른다.
function parry(early, { player = swordsman, mash = 0, script = {} } = {}) {
  const { battle, a, b } = setup(player);
  const { startup } = swordsman.moves.heavy;
  const events = [];
  for (let i = 0; i < 100; i++) {
    const pressed = [];
    const held = [];
    const blockAt = startup - early;
    if (i === blockAt || (mash && i < startup && i % mash === 0)) pressed.push('block');
    if ((i >= blockAt || mash) && i <= startup) held.push('block');
    if (script[i - startup]) {
      held.push('right');
      pressed.push(script[i - startup]);
    }
    battle.step([makeCommand({ held, pressed }), i === 0 ? makeCommand({ pressed: ['heavy'] }) : NONE]);
    events.push(...battle.events);
    if (i === startup) parry.atHit = { a: a.state, b: b.state, stun: b.stunFrames };
  }
  return { a, b, events };
}

test('닿기 직전에 막으면 패링이 되어 피해가 없고 상대가 굳는다', () => {
  const { a, events } = parry(balance.parryFrames - 1);
  assert.equal(events[0].type, 'parry');
  assert.deepEqual(parry.atHit, { a: 'block', b: 'parried', stun: balance.parriedFrames });
  assert.equal(a.health, a.maxHealth);
  assert.equal(a.gauge, balance.parryGauge);
});

test('너무 일찍 막으면 일반 막기이고, 연타해도 패링이 되지 않는다', () => {
  assert.equal(parry(balance.parryFrames).events[0].type, 'block');
  assert.equal(parry(1, { mash: 4 }).events[0].type, 'block');
});

for (const player of [swordsman, witch]) {
  test(`${player.name}: 패링 후 앞+강은 던지기가 되어 맞는다`, () => {
    const { b, events } = parry(4, { player, script: { 10: 'heavy' } });
    assert.deepEqual(events.filter((e) => e.defender).map((e) => e.type), ['parry', 'hit']);
    const { damage } = Object.values(player.projectiles).find((p) => p.sheet === (player === witch ? 'witch_ice_shard' : 'swordsman_sword_wave'));
    assert.equal(b.health, b.maxHealth - damage);
  });
}

test('게이지: 약 +5, 강 +15, 막히면 오르지 않고 최대치를 넘지 않는다', () => {
  for (const player of [swordsman, witch]) {
    for (const [key, gain] of [['L', 5], ['H', 15]]) {
      const open = setup(player, 1.2);
      play(open.battle, { 0: key }, 60);
      assert.equal(open.a.gauge, gain, `${player.name} ${key}`);
      const blocked = setup(player, 1.2);
      play(blocked.battle, { 0: key }, 60, GUARD);
      assert.equal(blocked.a.gauge, 0);
    }
  }
  const { a } = setup(swordsman);
  a.addGauge(999);
  assert.equal(a.gauge, balance.gaugeMax);
});

for (const player of [swordsman, witch]) {
  test(`${player.name} 특수공격: 게이지가 가득할 때만 나가고 컷인 동안 멈춘 뒤 적중한다`, () => {
    const { battle, a, b } = setup(player, 2);
    a.addGauge(balance.gaugeMax - 1);
    play(battle, { 0: 'V' }, 10);
    assert.equal(a.state, 'idle');

    a.addGauge(1);
    play(battle, { 0: 'V' }, 1);
    assert.equal(a.gauge, 0);
    assert.equal(battle.freeze, balance.cutinFrames);
    const { frame } = battle;
    play(battle, {}, balance.cutinFrames);
    assert.equal(battle.frame, frame);

    const { events } = play(battle, {}, 120);
    assert.equal(hits(events).length, 1);
    assert.ok(b.health <= b.maxHealth - 240);
    assert.equal(a.gauge, 0);
  });
}

test('특수공격은 이어지는 콤보 중간에 끼워 넣을 수 있다', () => {
  const { battle, a } = setup(swordsman);
  a.addGauge(balance.gaugeMax);
  const { moves } = play(battle, { 0: 'L', 8: 'V' }, 12);
  assert.deepEqual(moves, ['light', 'special']);
});

test('투사체: 사거리까지만 날아가고 점프로 피할 수 있으며 초기화하면 사라진다', () => {
  const { battle, b } = setup(witch, 9);
  const { events } = play(battle, { 0: 'H' }, 100);
  assert.deepEqual(events.map((e) => e.type), ['spawn', 'vanish']);
  assert.equal(b.health, b.maxHealth);

  const jump = setup(witch, 3);
  play(jump.battle, { 0: 'H' }, 110, (i) => (i === 28 ? makeCommand({ pressed: ['up'] }) : NONE));
  assert.equal(jump.b.health, jump.b.maxHealth);

  play(battle, { 0: 'H' }, 32);
  assert.equal(battle.projectiles.length, 1);
  battle.reset();
  assert.equal(battle.projectiles.length, 0);
});

test('데이터: 기술, 투사체, 이펙트, 리소스 이름이 서로 맞는다', () => {
  for (const { model, combos, moves, projectiles = {}, clips, rage } of Object.values(fighterData)) {
    assert.ok(resourceList.includes(model));
    for (const { move } of combos) assert.ok(moves[move], move);
    if (rage?.fx) assert.ok(resourceList.includes(`VFX/${rage.fx.sheet}.png`));
    for (const { spawns = [], cutin } of Object.values(moves)) {
      for (const { id } of spawns) assert.ok(projectiles[id], id);
      if (cutin) assert.ok(resourceList.includes(cutin), cutin);
    }
    const sheets = [
      ...[...Object.values(moves), ...Object.values(clips)].flatMap(({ fx = [] }) => fx.map((f) => f.sheet)),
      ...Object.values(projectiles).flatMap((p) => [p.sheet, p.endFx, p.groundFx?.sheet]).filter(Boolean),
    ];
    for (const sheet of sheets) assert.ok(resourceList.includes(`VFX/${sheet}.png`), sheet);
  }
});
