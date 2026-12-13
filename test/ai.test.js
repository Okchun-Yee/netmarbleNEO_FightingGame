import test from 'node:test';
import assert from 'node:assert/strict';
import balance from '../src/data/balance.json' with { type: 'json' };
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import opponentData from '../src/data/opponents.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Rng } from '../src/core/rng.js';
import { Battle } from '../src/game/battle.js';
import { CpuPlayer } from '../src/game/ai/cpu.js';
import { action, condition, selector, sequence, weightedRandom } from '../src/game/ai/bt.js';

const { swordsman, witch, kona } = fighterData;
const NONE = makeCommand();

function setup(player, seed = 1, changes = {}) {
  const battle = new Battle(player, kona);
  const cpu = new CpuPlayer({ ...opponentData.kona, ...changes }, seed);
  return { battle, cpu, a: battle.fighters[0], b: battle.fighters[1] };
}

test('난수: 시드가 같으면 순서가 같고, 가중치 비율대로 나온다', () => {
  const [x, y] = [new Rng(7), new Rng(7)];
  for (let i = 0; i < 20; i++) assert.equal(x.next(), y.next());
  const counts = { a: 0, b: 0, never: 0 };
  for (let i = 0; i < 10000; i++) counts[x.weighted({ a: 70, b: 30, never: 0 })]++;
  assert.ok(Math.abs(counts.a - 7000) < 300);
  assert.equal(counts.never, 0);
  for (let i = 0; i < 1000; i++) {
    const value = x.int(3, 5);
    assert.ok(value >= 3 && value <= 5);
  }
});

test('BT 노드: selector는 첫 성공에서, sequence는 첫 실패에서 멈춘다', () => {
  const log = [];
  const act = (name) => action(() => log.push(name));
  const no = condition(() => false);
  assert.equal(selector(sequence(act('a'), no, act('b')), act('c'), act('d'))({}), true);
  assert.deepEqual(log, ['a', 'c']);
  assert.equal(selector(no, no)({}), false);
  const pick = weightedRandom(() => ({ x: 1, y: 0 }), (name) => ({ x: act('x'), y: act('y') })[name]);
  pick({ rng: new Rng(1) });
  assert.equal(log.at(-1), 'x');
});

test('코나는 가만히 있는 상대에게 다가와 쓰러뜨린다', () => {
  const { battle, cpu, a } = setup(swordsman);
  for (let i = 0; i < 60 * 60 && !battle.isOver; i++) battle.step([NONE, cpu.command(battle)]);
  assert.equal(a.state, 'ko');
});

test('시드가 같으면 같은 판이 되고, CPU는 패링하지 않는다', () => {
  const run = (seed) => {
    const { battle, cpu, a, b } = setup(swordsman, seed);
    const log = [];
    for (let i = 0; i < 1800; i++) {
      const pressed = i % 50 === 0 ? ['light'] : i % 70 === 0 ? ['heavy'] : [];
      const held = a.x < b.x - 1.2 ? ['right'] : [];
      battle.step([makeCommand({ held, pressed }), cpu.command(battle)]);
      log.push(...battle.events.map((e) => `${battle.frame} ${e.type} ${e.damage}`));
    }
    return log;
  };
  assert.deepEqual(run(3), run(3));
  assert.notDeepEqual(run(3), run(4));
  for (const seed of [1, 2, 3, 4, 5]) assert.ok(!run(seed).some((line) => line.includes('parry')));
});

test('반응 시간이 지나야 공격을 보고 막는다', () => {
  const reactionFrames = 6;
  const { battle, cpu, b } = setup(witch, 1, {
    reactionFrames,
    attackInterval: [999, 999],
    threat: { guard: 1 },
    preferredDistance: [0, 99],
  });
  for (let i = 0; i < 40; i++) battle.step([NONE, cpu.command(battle)]);
  const start = battle.frame + 1;
  for (let i = 0; i < 60 && b.state !== 'block'; i++) {
    battle.step([i === 0 ? makeCommand({ pressed: ['light'] }) : NONE, cpu.command(battle)]);
  }
  assert.equal(b.state, 'block');
  assert.equal(battle.frame - start, reactionFrames + 1);
});

test('멀리서 쏜 투사체에는 shot, 가까이서 쏜 투사체에는 threat 비율로 대응한다', () => {
  for (const [distance, expected] of [[4, 'jump'], [1.5, 'block']]) {
    const { battle, cpu, a, b } = setup(witch, 1, {
      reactionFrames: 6,
      attackInterval: [999, 999],
      threat: { guard: 1 },
      shot: { jump: 1 },
      preferredDistance: [0, 99],
    });
    a.reset(-distance / 2, 1);
    b.reset(distance / 2, -1);
    const states = [];
    for (let i = 0; i < 30; i++) {
      battle.step([i === 0 ? makeCommand({ pressed: ['light'] }) : NONE, cpu.command(battle)]);
      states.push(b.state);
    }
    assert.equal(states.find((state) => !['idle', 'walk'].includes(state)), expected, `${distance}m`);
  }
});

test('코나의 모든 공격 동작은 발동되고 맞는다', () => {
  for (const button of ['light', 'heavy', 'special']) {
    const battle = new Battle(kona, swordsman);
    const [a, b] = battle.fighters;
    a.reset(-0.6, 1);
    b.reset(0.6, -1);
    if (button === 'special') a.addGauge(100);
    battle.step([makeCommand({ pressed: [button] }), NONE]);
    for (let i = 0; i < 60; i++) battle.step([NONE, NONE]);
    assert.equal(b.health, b.maxHealth - kona.moves[button].damage);
  }
});

test('붙어서 같은 공격만 반복하면 코나가 중간에 막는다', () => {
  for (const player of [swordsman, witch]) {
    let blocks = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { battle, cpu, a, b } = setup(player, seed);
      for (let i = 0; i < 1800 && !battle.isOver; i++) {
        const near = b.x - a.x < 1.3;
        const pressed = near && i % 45 === 0 ? ['light'] : [];
        battle.step([makeCommand({ held: near ? [] : ['right'], pressed }), cpu.command(battle)]);
        blocks += battle.events.filter((e) => e.type === 'block' && e.defender === b).length;
      }
    }
    assert.ok(blocks >= 10, `${player.name} ${blocks}`);
  }
});
