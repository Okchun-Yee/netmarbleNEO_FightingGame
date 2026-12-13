import test from 'node:test';
import assert from 'node:assert/strict';
import balance from '../src/data/balance.json' with { type: 'json' };
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Battle } from '../src/game/battle.js';
import { moveLength } from '../src/game/moves.js';

const { swordsman } = fighterData;
const { light, heavy } = swordsman.moves;
const NONE = makeCommand();
const hold = (...held) => makeCommand({ held });
const press = (...pressed) => makeCommand({ pressed });

// distance만큼 떨어져 마주 선 상태로 시작한다.
function setup(distance = 1) {
  const battle = new Battle(swordsman, swordsman);
  const [a, b] = battle.fighters;
  a.reset(-distance / 2, 1);
  b.reset(distance / 2, -1);
  return { battle, a, b };
}

function run(battle, frames, left = NONE, right = NONE) {
  const events = [];
  for (let i = 0; i < frames; i++) {
    battle.step([left, right]);
    events.push(...battle.events);
  }
  return events;
}

// 조건이 참이 될 때까지 걸린 프레임 수
function framesUntil(battle, condition, left = NONE, right = NONE) {
  for (let i = 0; i < 600; i++) {
    if (condition()) return i;
    battle.step([left, right]);
  }
  assert.fail('조건이 충족되지 않았습니다');
}

test('1초 걸으면 데이터의 속도만큼 이동하고, 뒤로는 더 느리다', () => {
  const { battle, a } = setup(8);
  run(battle, 60, hold('right'));
  assert.ok(Math.abs(a.x - (-4 + swordsman.walkSpeed)) < 1e-9);
  const x = a.x;
  run(battle, 60, hold('left'));
  assert.ok(Math.abs(a.x - (x - swordsman.backSpeed)) < 1e-9);
  run(battle, 1);
  assert.equal(a.state, 'idle');
});

test('무대 경계를 벗어나지 않고, 걸어서 상대를 통과하지 못한다', () => {
  const { battle, a, b } = setup(3);
  run(battle, 600, hold('left'));
  assert.equal(a.x, -balance.stage.halfWidth);
  run(battle, 900, hold('right'));
  assert.equal(b.x, balance.stage.halfWidth);
  assert.ok(Math.abs(b.x - a.x - balance.pushbox.w) < 0.06);
});

test('점프로 상대를 넘으면 착지 후 서로 돌아본다', () => {
  const { battle, a, b } = setup(1.4);
  battle.step([makeCommand({ held: ['right', 'up'], pressed: ['up'] }), NONE]);
  assert.equal(a.state, 'jump');
  let peak = 0;
  framesUntil(battle, () => ((peak = Math.max(peak, a.y)), a.grounded));
  assert.ok(peak > 1.8, `최고 높이 ${peak}`);
  run(battle, 2);
  assert.ok(a.x > b.x);
  assert.deepEqual([a.facing, b.facing], [-1, 1]);
});

for (const [id, move] of Object.entries({ light, heavy })) {
  test(`${id}: 발동 프레임 뒤에 한 번만 맞고 데미지와 경직이 적용된다`, () => {
    const { battle, a, b } = setup();
    battle.step([press(id), NONE]);
    assert.equal(a.movePhase, 'startup');
    assert.equal(run(battle, move.startup - 1).length, 0);
    const [hit] = run(battle, 1);
    assert.equal(hit.type, 'hit');
    assert.equal(b.health, b.maxHealth - move.damage);
    assert.equal(b.state, 'hitstun');

    const total = moveLength(move);
    const attackerFree = framesUntil(battle, () => a.state !== 'attack');
    assert.equal(attackerFree, total - move.startup);
    assert.equal(b.health, b.maxHealth - move.damage);
  });

  test(`${id}: 경직 프레임이 끝나면 움직일 수 있다`, () => {
    const { battle, b } = setup();
    battle.step([press(id), NONE]);
    run(battle, move.startup);
    assert.equal(framesUntil(battle, () => b.state !== 'hitstun'), move.hitstun);
  });

  test(`${id}: 막으면 데미지가 줄고 공격한 쪽이 더 오래 굳는다`, () => {
    const { battle, a, b } = setup();
    battle.step([press(id), hold('block')]);
    const [event] = run(battle, move.startup, NONE, hold('block'));
    assert.equal(event.type, 'block');
    assert.equal(b.health, b.maxHealth - Math.round(move.damage * balance.blockDamageRate));
    assert.equal(b.state, 'blockstun');
    framesUntil(battle, () => b.state !== 'blockstun', NONE, hold('block'));
    assert.equal(b.state, 'block');
    assert.equal(a.state, 'attack');
  });

  test(`${id}: 사거리 밖에서는 맞지 않는다`, () => {
    const { battle, b } = setup(2.5);
    run(battle, 1, press(id));
    assert.equal(run(battle, moveLength(move)).length, 0);
    assert.equal(b.health, b.maxHealth);
  });
}

test('등 뒤에서 맞으면 막을 수 없다', () => {
  const { battle, a, b } = setup();
  battle.step([press('light'), hold('block')]);
  b.facing = 1;
  b.enter('blockstun');
  b.stunFrames = 60;
  const [event] = run(battle, light.startup);
  assert.equal(event.type, 'hit');
  assert.equal(a.moveConnected, true);
});

test('같은 프레임에 서로 때리면 둘 다 맞는다', () => {
  const { battle, a, b } = setup();
  battle.step([press('light'), press('light')]);
  assert.equal(run(battle, light.startup).length, 2);
  assert.deepEqual([a.state, b.state], ['hitstun', 'hitstun']);
  assert.equal(a.health, b.health);
});

test('경직이 끝나기 직전에 누른 공격은 이어서 나가고, 너무 일찍 누르면 버려진다', () => {
  // 강 → 약은 콤보 표에 없으므로 강공격의 경직을 끝까지 받는다.
  for (const [early, expected] of [[4, 'attack'], [balance.inputBufferFrames + 4, 'idle']]) {
    const { battle, a } = setup(4);
    battle.step([press('heavy'), NONE]);
    run(battle, moveLength(heavy) - early - 1);
    battle.step([press('light'), NONE]);
    run(battle, early);
    assert.equal(a.state, expected);
    if (expected === 'attack') assert.equal(a.move, light);
  }
});

test('공중에서 맞으면 다운되고, 다운과 기상 중에는 무적이다', () => {
  const { battle, a, b } = setup();
  b.enter('jump');
  b.y = 0.5;
  battle.step([press('light'), NONE]);
  run(battle, light.startup);
  assert.equal(b.state, 'down');
  const health = b.health;

  b.x = a.x + 0.8;
  battle.step([NONE, NONE]);
  framesUntil(battle, () => a.state === 'idle');
  battle.step([press('light'), NONE]);
  run(battle, light.startup + light.active);
  assert.equal(b.health, health);

  framesUntil(battle, () => b.state === 'getup');
  assert.equal(framesUntil(battle, () => b.state === 'idle'), balance.getupFrames);
});

test('벽에 몰린 상대를 때리면 공격한 쪽이 밀려난다', () => {
  const { battle, a, b } = setup();
  a.reset(balance.stage.halfWidth - 1, 1);
  b.reset(balance.stage.halfWidth, -1);
  battle.step([press('heavy'), NONE]);
  run(battle, heavy.startup + 20);
  assert.equal(b.x, balance.stage.halfWidth);
  assert.ok(b.x - a.x > 1.5);
});

test('체력이 0이 되면 KO되고 더는 움직이지 않는다', () => {
  const { battle, b } = setup();
  b.health = 10;
  battle.step([press('light'), NONE]);
  run(battle, light.startup);
  assert.equal(b.health, 0);
  run(battle, 200, NONE, hold('left'));
  assert.equal(b.state, 'ko');
});

test('좌우가 바뀌어도 결과가 같다', () => {
  const inputs = (frame) =>
    frame % 40 === 0 ? ['light'] : frame % 55 === 0 ? ['heavy'] : frame % 130 === 0 ? ['up'] : [];
  const play = (mirror) => {
    const { battle, a, b } = setup(3);
    for (let i = 1; i < 600; i++) {
      const toward = makeCommand({ held: [mirror ? 'left' : 'right'], pressed: inputs(i) });
      battle.step(mirror ? [NONE, toward] : [toward, NONE]);
    }
    return mirror ? [b.health, a.health, -b.x, -a.x] : [a.health, b.health, a.x, b.x];
  };
  const left = play(false);
  const right = play(true);
  left.forEach((value, i) => assert.ok(Math.abs(value - right[i]) < 1e-9));
  assert.ok(left[1] < swordsman.health);
});
