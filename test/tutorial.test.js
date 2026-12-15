import test from 'node:test';
import assert from 'node:assert/strict';
import balance from '../src/data/balance.json' with { type: 'json' };
import fighters from '../src/data/fighters.json' with { type: 'json' };
import data from '../src/data/tutorial.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Tutorial } from '../src/game/tutorial.js';

const IDS = data.steps.map(({ id }) => id);

// 지정한 단계에서 시작한다. input(frame, tutorial)이 매 프레임의 { pressed, held }를 정한다.
function setup(id) {
  const keyboard = { next: {}, command: () => makeCommand(keyboard.next), reset() {} };
  const dummy = { ...fighters.swordsman, name: '허수아비' };
  const tutorial = new Tutorial(data, { player: fighters[data.player], dummy }, keyboard);
  while (tutorial.current.id !== id) tutorial.next();
  const [player, foe] = tutorial.battle.fighters;
  const run = (frames, input = () => ({})) => {
    for (let i = 0; i < frames && !tutorial.cleared && !tutorial.finished; i++) {
      keyboard.next = input(i, tutorial);
      tutorial.step();
    }
    keyboard.next = {};
    return tutorial;
  };
  return { tutorial, player, foe, run, keyboard };
}

test('튜토리얼: 여섯 단계가 순서대로 있고, 실전 전까지 건너뛰어도 이어진다', () => {
  assert.deepEqual(IDS, ['move', 'attack', 'guard', 'combo', 'special', 'spar']);
  const { tutorial } = setup('spar');
  assert.notEqual(tutorial.round, tutorial);
  tutorial.next();
  assert.ok(tutorial.finished);
});

test('1단계: 표시 지점까지 걷고 점프하면 성공하고, 잠시 뒤 다음 단계로 간다', () => {
  const { tutorial, run } = setup('move');
  run(60, () => ({ held: ['right'] }));
  assert.equal(tutorial.marker, 1);
  run(200, () => ({ held: tutorial.marker === null ? [] : ['right'] }));
  assert.equal(tutorial.marker, null);
  assert.ok(!tutorial.cleared);
  run(5, (i) => ({ pressed: i === 0 ? ['up'] : [] }));
  assert.ok(tutorial.cleared);
  for (let i = 0; i < 100; i++) tutorial.step();
  assert.equal(tutorial.current.id, 'attack');
});

test('2단계: 약·강공격을 세 번씩 맞혀야 하고, 헛친 것은 세지 않는다', () => {
  const { tutorial, player, foe, run } = setup('attack');
  run(60, (i) => ({ pressed: i === 0 ? ['light'] : [] }));
  assert.equal(tutorial.progress.light, 0);
  const near = (button) => (i) => {
    const far = foe.x - player.x > 1;
    return { held: far ? ['right'] : [], pressed: !far && i % 60 === 0 ? [button] : [] };
  };
  while (tutorial.progress.light < 3) run(60, near('light'));
  assert.ok(!tutorial.cleared);
  while (!tutorial.cleared) run(60, near('heavy'));
  assert.equal(tutorial.progress.heavy, 3);
  assert.ok(foe.health > 0);
});

test('2단계: 콤보로 이어 쳐도 버튼마다 한 번씩 센다', () => {
  const { tutorial, player, foe, run } = setup('attack');
  player.x = foe.x - 1;
  run(120, (i) => ({ pressed: [0, 20, 42].includes(i) ? ['heavy'] : [] }));
  assert.equal(tutorial.progress.heavy, 3);
});

test('3단계: 계속 막고 있으면 막기만 세고, 닿기 직전에 누르면 패링이 된다', () => {
  const { tutorial, run } = setup('guard');
  run(900, () => ({ held: ['block'] }));
  assert.ok(tutorial.progress.block >= 3);
  assert.equal(tutorial.progress.parry, 0);
  // 화면의 노란 구간(패링 판정)에 들어온 순간 누른다.
  run(600, () => {
    const now = tutorial.untilHit === balance.parryFrames - 1;
    return { pressed: now ? ['block'] : [], held: tutorial.untilHit < balance.parryFrames ? ['block'] : [] };
  });
  assert.equal(tutorial.progress.parry, 1);
  assert.ok(tutorial.cleared);
});

test('3단계: 맞기만 해도 쓰러지지 않는다', () => {
  const { tutorial, player, run } = setup('guard');
  let hits = 0;
  run(6000, () => {
    hits += tutorial.battle.events.filter(({ type }) => type === 'hit').length;
    return {};
  });
  assert.ok(hits > 15);
  assert.notEqual(player.state, 'ko');
});

for (const [button, gap] of [['light', 12], ['heavy', 20]]) {
  test(`4단계: ${button} 세 번을 이으면 칸이 차례로 켜지고 성공한다`, () => {
    const { tutorial, run } = setup('combo');
    const row = button === 'light' ? 0 : 1;
    const seen = new Set();
    run(200, (i) => {
      seen.add(tutorial.comboProgress()[row].done);
      return { pressed: [0, gap, gap * 2 + 2].includes(i) ? [button] : [] };
    });
    assert.ok(tutorial.cleared);
    assert.deepEqual([...seen], [0, 1, 2, 3]);
  });
}

test('4단계: 이어지지 않은 공격으로는 성공하지 않는다', () => {
  const { tutorial, player, foe, run } = setup('combo');
  run(600, (i) => ({ held: foe.x - player.x > 1 ? ['right'] : [], pressed: i % 70 === 0 ? ['light'] : [] }));
  assert.ok(!tutorial.cleared);
});

test('5단계: 게이지가 가득 차 있고, 빗나가면 다시 채워 준다', () => {
  const { tutorial, player, foe, run } = setup('special');
  player.x = -5.5;
  foe.x = 5.5;
  run(2);
  assert.ok(player.gaugeFull);
  run(200, (i) => ({ pressed: i === 0 ? ['special'] : [] }));
  assert.ok(player.gaugeFull && !tutorial.cleared);
  player.x = foe.x - 1.2;
  run(200, (i) => ({ pressed: i === 0 ? ['special'] : [] }));
  assert.ok(tutorial.cleared);
});

test('6단계: 이기든 지든 한 판으로 끝난다', () => {
  for (const side of [0, 1]) {
    const { tutorial, run } = setup('spar');
    while (tutorial.round.phase !== 'fight') run(1);
    const fighter = tutorial.battle.fighters[side];
    fighter.health = 0;
    fighter.enter('ko');
    run(1000);
    assert.ok(tutorial.finished);
    assert.equal(tutorial.progress.win, side === 1 ? 1 : 0);
  }
});
