import test from 'node:test';
import assert from 'node:assert/strict';
import balance from '../src/data/balance.json' with { type: 'json' };
import challenge from '../src/data/challenge.json' with { type: 'json' };
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import opponentData from '../src/data/opponents.json' with { type: 'json' };
import resourceList from '../src/data/resources.json' with { type: 'json' };
import stages from '../src/data/stages.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { CpuPlayer } from '../src/game/ai/cpu.js';
import { Battle } from '../src/game/battle.js';

const { swordsman, witch, reindeer, relixx } = fighterData;
const { wing_triple: triple, glide_strike: glide, judgement_blow: judgement } = relixx.moves;
const PLAYERS = [swordsman, witch];
const NONE = makeCommand();
const press = (button, ...held) => makeCommand({ pressed: [button], held });
const hold = (...held) => makeCommand({ held });
const INPUT = { triple: press('heavy', 'left'), glide: press('heavy', 'right'), judgement: press('light', 'left') };

// 천사씨(b)가 첫 프레임에 기술을 쓴다. respond(frame, a, b)가 플레이어(a)의 입력이다.
function duel(player, name, distance, respond, frames = 160) {
  const battle = new Battle(player, relixx);
  const [a, b] = battle.fighters;
  a.reset(-distance / 2, 1);
  b.reset(distance / 2, -1);
  const log = [];
  for (let i = 0; i < frames; i++) {
    battle.step([respond(i, a, b) ?? NONE, i === 0 ? INPUT[name] : NONE]);
    for (const event of battle.events) log.push({ ...event, frame: i, taken: event.defender === a });
  }
  return { a, b, taken: log.filter((e) => e.taken).map((e) => e.type), dealt: log.filter((e) => e.defender === b), log };
}

// 막다가 굳은 것이 풀린 첫 프레임부터 약공격을 누른다.
const guardThen = (count) => {
  let blocked = 0;
  let last = null;
  return (i, a) => {
    if (a.state === 'blockstun' && a.actionId !== last) {
      blocked++;
      last = a.actionId;
    }
    return blocked >= count && a.state === 'blockstun' && a.stateFrame >= a.stunFrames - 1 ? press('light') : blocked >= count && a.state !== 'blockstun' ? NONE : hold('block');
  };
};

for (const player of PLAYERS) {
  test(`천사씨 날개 3연타: ${player.name}가 끝까지 막으면 반격이 들어가고, 중간에 반격하면 맞는다`, () => {
    const full = duel(player, 'triple', 1.2, guardThen(3));
    assert.deepEqual(full.taken, ['block', 'block', 'block']);
    assert.equal(full.dealt[0]?.type, 'hit');
    for (const count of [1, 2]) {
      const early = duel(player, 'triple', 1.2, guardThen(count));
      assert.equal(early.taken[count], 'hit', `${count}타 뒤 반격`);
      assert.ok(early.taken.length > count);
    }
  });

  test(`천사씨 날개 3연타: ${player.name}가 점프하면 공중에서 맞는다`, () => {
    for (const jump of [8, 14, 20]) {
      const { taken } = duel(player, 'triple', 1.2, (i) => (i === jump ? press('up') : NONE));
      assert.ok(taken.includes('hit'), `${jump}프레임에 점프`);
    }
  });

  test(`천사씨 활강 돌진: ${player.name}가 막으면 막기가 깨지고, 가만히 있으면 넘어진다`, () => {
    for (const distance of [1.5, 3, 4.5]) {
      const guard = duel(player, 'glide', distance, () => hold('block'));
      assert.equal(guard.taken[0], 'break', `${distance}m`);
      const late = duel(player, 'glide', distance, (i) => (i >= 36 && i % 2 ? press('block', 'block') : NONE));
      assert.ok(!late.taken.includes('parry')); // 막기로도 패링으로도 받을 수 없다.
      const still = duel(player, 'glide', distance, () => NONE, 70);
      assert.deepEqual([still.taken[0], still.a.state], ['hit', 'down']);
    }
  });

  test(`천사씨 활강 돌진: ${player.name}가 점프로 넘으면 뒤를 잡아 반격할 수 있다`, () => {
    let crossed = 0;
    for (const distance of [2, 3, 4]) {
      for (const jump of [30, 34, 38]) {
        const { taken, dealt, a, b } = duel(player, 'glide', distance, (i, a, b) => {
          if (i === jump) return press('up', 'right');
          if (i < jump + 2 || !a.grounded) return NONE;
          return Math.abs(a.x - b.x) > 1.2 ? hold(b.x > a.x ? 'right' : 'left') : i % 4 ? NONE : press('light');
        });
        if (taken.length === 0 && dealt[0]?.type === 'hit') crossed++;
        assert.ok(a && b);
      }
    }
    assert.ok(crossed >= 7, `${crossed}/9`);
  });

  test(`천사씨 심판의 일격: ${player.name}가 패링하면 앞+강 반격이 확정된다`, () => {
    const hitFrame = judgement.startup;
    const { taken, dealt } = duel(player, 'judgement', 1.8, (i, a) => {
      if (i >= hitFrame - 4 && i <= hitFrame && a.state !== 'block') return press('block', 'block');
      if (i >= hitFrame - 4 && i <= hitFrame) return hold('block');
      return i === hitFrame + 4 ? press('heavy', 'right') : NONE;
    });
    assert.deepEqual(taken, ['parry']);
    assert.deepEqual([dealt[0]?.type, dealt[0]?.hit.damage > 100], ['hit', true]);
  });

  test(`천사씨 심판의 일격: ${player.name}가 그냥 막으면 밀려나 반격이 닿지 않고, 맞으면 크게 다친다`, () => {
    const blocked = duel(player, 'judgement', 1.8, guardThen(1), judgement.startup + judgement.active + judgement.recovery);
    assert.deepEqual([blocked.taken, blocked.dealt.length], [['block'], 0]);
    assert.ok(Math.abs(blocked.a.x - blocked.b.x) > 2);
    const hit = duel(player, 'judgement', 1.8, () => NONE);
    assert.equal(hit.taken[0], 'hit');
    assert.equal(hit.a.maxHealth - hit.a.health, Math.round(judgement.damage * 1.25));
    // 준비 동작을 때려도 끊기지 않는다. 데미지는 들어간다.
    const poke = duel(player, 'judgement', 1.6, (i) => (i === 10 ? press('light') : NONE));
    assert.equal(poke.dealt[0]?.type, 'hit');
    assert.ok(poke.taken.includes('hit') && poke.b.health < poke.b.maxHealth);
  });
}

test('천사씨 성광: 걸으면 피하고, 서 있으면 맞는다', () => {
  const run = (walk) => {
    const battle = new Battle(swordsman, relixx);
    const [a, b] = battle.fighters;
    a.reset(-4, 1);
    b.reset(1, -1);
    b.addGauge(balance.gaugeMax);
    const taken = [];
    for (let i = 0; i < 260; i++) {
      battle.step([walk ? hold('right') : NONE, i === 0 ? press('special') : NONE]);
      taken.push(...battle.events.filter((e) => e.defender === a).map((e) => e.type));
      if (walk && a.x > 0) a.x = -4; // 부딪히지 않고 계속 걷게 한다.
    }
    return taken;
  };
  assert.ok(run(false).includes('hit'));
  assert.deepEqual(run(true), []);
});

test('천사씨 예고 동작은 사람이 반응할 수 있을 만큼 길다', () => {
  assert.ok(triple.startup >= 24);
  assert.ok(glide.startup >= 36);
  assert.ok(judgement.startup >= 48);
  assert.ok(triple.recovery > 40 && glide.recovery > 40); // 올바르게 대응하면 큰 빈틈
});

test('난이도 배율: 보스의 1.5배로 시작해 각성하면 2배가 된다 (GDD 6-5)', () => {
  const boss = opponentData.reindeer;
  const angel = opponentData.relixx;
  assert.deepEqual([angel.reactionFrames, angel.attackInterval], [boss.reactionFrames, boss.attackInterval]);
  assert.equal(relixx.health, reindeer.health * 1.5);
  assert.equal(angel.threat.guard, boss.threat.guard);

  const battle = new Battle(swordsman, relixx);
  const [, b] = battle.fighters;
  const cpu = new CpuPlayer(angel, 1);
  const speed = () => {
    cpu.command(battle);
    const { reactionFrames, attackInterval } = cpu.executor.personality;
    assert.equal(cpu.contextBuilder.reactionFrames, reactionFrames);
    return [b.scale, b.damageRate, reactionFrames, ...attackInterval];
  };
  assert.deepEqual(speed(), [1.5, 1.25, 7, 17, 37]);
  assert.equal(b.gauge, 0);

  b.health = b.maxHealth / 2;
  battle.step([NONE, NONE]);
  assert.deepEqual(battle.events.map((e) => e.type), ['rage']);
  assert.deepEqual([b.gaugeFull, b.maxHealth], [true, relixx.health]);
  assert.deepEqual(speed(), [2, 1.5, 6, 13, 28]);
  b.gauge = 0;
  for (let i = 0; i < 60; i++) battle.step([NONE, NONE]);
  assert.ok(Math.abs(b.gauge - 9) < 0.01);
});

test('난이도 배율이 없는 캐릭터는 그대로다', () => {
  const [a, b] = new Battle(swordsman, reindeer).fighters;
  for (const fighter of [a, b]) assert.deepEqual([fighter.scale, fighter.damageRate], [1, 1]);
});

test('천사씨는 거리에 따라 콤보 세 가지와 성광을 모두 쓴다', () => {
  const used = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const battle = new Battle(swordsman, relixx);
    const [a, b] = battle.fighters;
    const cpu = new CpuPlayer(opponentData.relixx, seed);
    if (seed % 2) b.health = b.maxHealth * 0.5;
    for (let i = 0; i < 1500; i++) {
      battle.step([hold(i % 240 < 120 ? 'left' : 'right'), cpu.command(battle)]);
      a.health = a.maxHealth;
      if (b.move) used.add(b.moveId);
    }
  }
  for (const name of ['wing_triple', 'glide_strike', 'judgement_blow', 'special']) assert.ok(used.has(name), `${name}: ${[...used]}`);
});

test('데이터: 도전 모드의 상대, 무대, 그림이 모두 있다', () => {
  const { opponent, stage, portrait, badge, intro, invitation, tips } = challenge;
  assert.ok(fighterData[opponent] && opponentData[opponent] && stages[stage]);
  for (const path of [portrait, badge, stages[stage].model]) assert.ok(resourceList.includes(path), path);
  assert.ok(intro && invitation && tips.length === 3);
});
