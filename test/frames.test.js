import test from 'node:test';
import assert from 'node:assert/strict';
import balance from '../src/data/balance.json' with { type: 'json' };
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import opponentData from '../src/data/opponents.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Battle } from '../src/game/battle.js';
import { CpuPlayer } from '../src/game/ai/cpu.js';
import { moveLength } from '../src/game/moves.js';
import { frameRow, heavyRisk } from '../tools/frames.mjs';

const { swordsman, witch, kona } = fighterData;
const NONE = makeCommand();
const press = (button, ...held) => makeCommand({ pressed: [button], held });

function setup(left, right, distance = 1) {
  const battle = new Battle(left, right);
  const [a, b] = battle.fighters;
  a.reset(-distance / 2, 1);
  b.reset(distance / 2, -1);
  return { battle, a, b };
}

const PAIRS = [[swordsman, kona], [kona, swordsman], [witch, kona], [kona, witch]];

for (const [user, foe] of PAIRS) {
  const { interrupt } = heavyRisk(user, foe);

  test(`${user.name} 강공격은 ${foe.name} 약공격에 끊긴다`, () => {
    assert.ok(interrupt >= 8, `끊기는 구간 ${interrupt}`);
    const { battle, a } = setup(user, foe);
    // 강공격보다 interrupt - 1 프레임 늦게 누른 약공격이 먼저 닿는다.
    for (let i = 0; i < 40; i++) {
      battle.step([i === 0 ? press('heavy') : NONE, i === interrupt - 1 ? press('light') : NONE]);
      if (battle.events.some((e) => e.type === 'hit')) break;
    }
    assert.equal(battle.events.find((e) => e.type === 'hit')?.defender, a);
  });
}

test('강공격은 약공격보다 느리고, 빗나가거나 막히면 더 오래 굳는다', () => {
  for (const fighter of Object.values(fighterData)) {
    const light = frameRow(fighter, 'light');
    const heavy = frameRow(fighter, 'heavy');
    assert.ok(heavy.startup >= light.startup + 12, `${fighter.name} 발동`);
    assert.ok(heavy.total > light.total, `${fighter.name} 전체`);
    assert.ok(heavy.onBlock < light.onBlock, `${fighter.name} 막힘`);
    assert.ok(heavy.damage > light.damage, `${fighter.name} 데미지`);
  }
});

test('강공격을 막으면 약공격 반격이 확정으로 들어간다', () => {
  for (const [user, foe] of PAIRS) {
    assert.ok(heavyRisk(user, foe).punish >= 3, `${user.name} 강 ← ${foe.name} 약`);
  }
  // 공격한 쪽은 움직일 수 있게 되자마자 막으려 하고, 막은 쪽은 경직이 풀리자마자 약공격을 누른다.
  const { battle, a, b } = setup(swordsman, kona);
  let hit = null;
  for (let i = 0; i < 120 && !hit; i++) {
    const free = b.state === 'blockstun' && b.stateFrame === b.stunFrames - 1;
    const guarding = i < 40 && b.state !== 'blockstun';
    const right = free ? press('light') : guarding ? makeCommand({ held: ['block'] }) : NONE;
    battle.step([i === 0 ? press('heavy') : makeCommand({ held: ['block'] }), right]);
    hit = battle.events.find((e) => e.defender === a);
  }
  assert.equal(hit?.type, 'hit');
});

test('코나는 막은 강공격의 빈틈에 반격하고, 약공격에는 반격하지 않는다', () => {
  const counters = (button) => {
    let count = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { battle, a, b } = setup(swordsman, kona);
      const personality = { ...opponentData.kona, attackInterval: [999, 999], threat: { ignore: 1 }, punish: { wait: 1 } };
      const cpu = new CpuPlayer(personality, seed);
      for (let i = 0; i < 90; i++) {
        const command = cpu.command(battle);
        const beforeHit = i <= swordsman.moves[button].startup;
        battle.step([i === 0 ? press(button) : NONE, beforeHit ? makeCommand({ held: ['block'] }) : command]);
        if (battle.events.some((e) => e.type === 'hit' && e.defender === a)) count++;
      }
      assert.ok(b.health < balance.health);
    }
    return count;
  };
  const heavy = counters('heavy');
  assert.ok(heavy >= 5 && heavy <= 15, `${heavy}/20`);
  assert.equal(counters('light'), 0);
});

test('빗나간 근접 공격은 다음 공격으로 경직을 끊을 수 없다', () => {
  const { battle, a } = setup(swordsman, kona, 5);
  battle.step([press('heavy'), NONE]);
  const { actionId } = a;
  const total = moveLength(swordsman.moves.heavy);
  for (let i = 1; i < total; i++) {
    battle.step([i % 10 === 0 ? press('heavy') : NONE, NONE]);
    assert.equal(a.actionId, actionId);
  }
});

// wait 프레임 동안 점프한 뒤 button을 누르고, 착지 경직이 끝날 때까지 진행한다.
function jumpAttack(player, button, { wait = 14, distance = 1, right = NONE, forward = false } = {}) {
  const { battle, a, b } = setup(player, kona, distance);
  const held = forward ? ['right'] : [];
  const log = { events: [], peak: 0, pressY: null, landed: null, free: null, minVy: 0 };
  for (let i = 0; i < 150; i++) {
    const command = i === 0 ? press('up', ...held) : i === wait ? press(button) : NONE;
    if (i === wait) log.pressY = a.y;
    battle.step([command, right]);
    log.events.push(...battle.events);
    log.peak = Math.max(log.peak, a.y);
    log.minVy = Math.min(log.minVy, a.vy);
    if (log.landed === null && a.landedAt !== null) log.landed = i;
    if (log.landed !== null && a.state === 'idle') {
      log.free = i;
      break;
    }
  }
  return { ...log, a, b };
}

test('소드맨 점프 약공격: 떨어지면서 한 번 맞고 착지 후 바로 움직인다', () => {
  const jumpLight = swordsman.moves.jump_light;
  const { events, b, landed, free } = jumpAttack(swordsman, 'light');
  assert.deepEqual(events.map((e) => e.type), ['hit']);
  assert.equal(b.health, balance.health - jumpLight.damage);
  assert.equal(free - landed, jumpLight.recovery);
});

for (const player of [swordsman, witch]) {
  const { jump_light: jumpLight, jump_heavy: jumpHeavy } = player.moves;

  test(`${player.name} 점프 강공격: 공중에 잠깐 머문 뒤 빠르게 떨어져 쓰러뜨리고, 착지 후 크게 굳는다`, () => {
    const heavy = jumpAttack(player, 'heavy');
    assert.deepEqual(heavy.events.map((e) => e.type), ['hit']);
    assert.equal(heavy.b.health, balance.health - jumpHeavy.damage);
    assert.ok(heavy.events[0].hit.knockdown);
    assert.ok(heavy.minVy <= -jumpHeavy.fallSpeed);
    assert.equal(heavy.free - heavy.landed, jumpHeavy.recovery);
    assert.ok(jumpHeavy.recovery >= jumpLight.recovery * 2);
    // 발동이 느려 더 높은 곳에서 멈추지만, 떨어지는 시간은 자유 낙하보다 짧다.
    const fall = heavy.landed - 14 - jumpHeavy.startup;
    assert.ok(fall < 10, `낙하 ${fall}프레임`);
  });

  test(`${player.name} 점프 강공격은 막히거나 빗나가면 약공격 반격이 들어간다`, () => {
    const blocked = jumpAttack(player, 'heavy', { right: makeCommand({ held: ['block'] }) });
    const [event] = blocked.events;
    assert.equal(event.type, 'block');
    assert.ok(jumpHeavy.recovery - jumpHeavy.blockstun >= kona.moves.light.startup);
    assert.equal(jumpAttack(player, 'heavy', { distance: 4 }).events.length, 0);
    assert.ok(jumpHeavy.recovery > kona.moves.light.startup + 10);
  });
}

test('위치 점프 약공격: 공중에서 대각선 아래로 쏜 마법탄이 맞는다', () => {
  const { events, b, landed, free } = jumpAttack(witch, 'light', { distance: 2 });
  const types = events.map((e) => e.type);
  assert.deepEqual(types, ['spawn', 'hit', 'vanish']);
  const { projectile } = events[0];
  assert.ok(projectile.vx > 0 && projectile.vy < 0);
  assert.equal(b.health, balance.health - witch.projectiles.bolt_air.damage);
  assert.equal(free - landed, witch.moves.jump_light.recovery);
});

test('위치 점프 약공격은 언제 눌러도 나가고, 멀리 있는 상대에게 닿기 전에 바닥에서 사라진다', () => {
  for (let wait = 4; wait <= 40; wait++) {
    const { events, pressY } = jumpAttack(witch, 'light', { wait, distance: 5 });
    if (pressY < balance.airAttackMinHeight) continue;
    assert.deepEqual(events.map((e) => e.type), ['spawn', 'vanish'], `${wait}프레임`);
    assert.equal(events[1].projectile.y, 0);
  }
});

test('바닥에 가까우면 점프 공격이 나가지 않고, 점프 한 번에 한 번만 공격한다', () => {
  const { battle, a } = setup(swordsman, kona, 5);
  battle.step([press('up'), NONE]);
  const used = new Set();
  for (let i = 0; i < 60; i++) {
    battle.step([i % 4 === 0 ? press('light') : NONE, NONE]);
    if (a.move?.air) used.add(a.actionId);
    if (a.move?.air && a.stateFrame === 0) assert.ok(a.prevY >= balance.airAttackMinHeight);
  }
  assert.equal(used.size, 1);
});

test('코나는 뛰어드는 점프 강공격을 어느 정도 막고, 막으면 반격하기도 한다', () => {
  let blocks = 0;
  let counters = 0;
  const trials = 60;
  for (let seed = 1; seed <= trials; seed++) {
    const { battle, a } = setup(swordsman, kona, 2);
    const cpu = new CpuPlayer({ ...opponentData.kona, attackInterval: [999, 999] }, seed);
    for (let i = 0; i < 110; i++) {
      const command = i === 0 ? press('up', 'right') : i === 12 ? press('heavy') : NONE;
      battle.step([command, cpu.command(battle)]);
      if (battle.events.some((e) => e.type === 'block')) blocks++;
      if (battle.events.some((e) => e.type === 'hit' && e.defender === a)) counters++;
    }
  }
  assert.ok(blocks >= trials * 0.3 && blocks <= trials * 0.85, `막기 ${blocks}/${trials}`);
  assert.ok(counters > 0 && counters <= blocks, `반격 ${counters}/${blocks}`);
});

for (const player of [swordsman, witch]) {
  const jumpLight = player.moves.jump_light;

  test(`${player.name} 점프 약공격만 반복해서는 끝없이 이어지지 않는다`, () => {
    for (let wait = 5; wait <= 40; wait++) {
      for (let second = 5; second <= 40; second++) {
        const { battle, b } = setup(player, kona);
        const [a] = battle.fighters;
        let jumps = 0;
        let jumpFrame = 0;
        let combo = 0;
        let best = 0;
        for (let i = 0; i < 400; i++) {
          let command = NONE;
          if (a.state === 'idle' || (a.landedAt !== null && a.stateFrame - a.landedAt >= jumpLight.recovery - 1)) {
            command = press('up', 'right');
            jumps++;
            jumpFrame = i;
          } else if (i - jumpFrame === (jumps % 2 ? wait : second)) command = press('light');
          const guard = b.health < balance.health ? makeCommand({ held: ['block'] }) : NONE;
          battle.step([command, guard]);
          for (const e of battle.events) {
            combo = e.type === 'hit' && e.defender === b ? combo + 1 : 0;
            best = Math.max(best, combo);
          }
        }
        assert.ok(best <= 2, `${wait}/${second}: ${best}번 연속`);
      }
    }
  });
}
