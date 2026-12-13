import test from 'node:test';
import assert from 'node:assert/strict';
import balance from '../src/data/balance.json' with { type: 'json' };
import challenge from '../src/data/challenge.json' with { type: 'json' };
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import opponentData from '../src/data/opponents.json' with { type: 'json' };
import resourceList from '../src/data/resources.json' with { type: 'json' };
import rounds from '../src/data/rounds.json' with { type: 'json' };
import stages from '../src/data/stages.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { CpuPlayer } from '../src/game/ai/cpu.js';
import { Battle } from '../src/game/battle.js';
import { Campaign } from '../src/game/campaign.js';
import { Round } from '../src/game/round.js';

const { swordsman, kona, reindeer } = fighterData;
const NONE = makeCommand();
const idle = () => ({ command: () => NONE, reset() {} });

function setup(left = idle(), right = idle(), foe = kona) {
  const round = new Round(new Battle(swordsman, foe), [left, right]);
  const [a, b] = round.battle.fighters;
  return { round, a, b };
}

function until(round, condition, limit = 6000) {
  for (let i = 0; i < limit; i++) {
    if (condition()) return i;
    round.step();
  }
  assert.fail(`조건이 충족되지 않았습니다 (${round.phase})`);
}

const fight = (round) => until(round, () => round.phase === 'fight');

// 다음 판이 시작되거나 라운드가 끝날 때까지 진행한다.
function knockOut(round, fighter) {
  fight(round);
  fighter.health = 0;
  fighter.enter('ko');
  const { game } = round;
  until(round, () => round.game > game || round.phase === 'done');
}

test('라운드: 두 판을 먼저 이기면 끝나고, 판마다 체력과 게이지가 처음으로 돌아간다', () => {
  const { round, a, b } = setup();
  a.addGauge(50);
  knockOut(round, b);
  assert.deepEqual(round.wins, [1, 0]);
  assert.equal(round.game, 2);
  assert.equal(round.phase, 'intro');
  assert.deepEqual([b.health, b.state, a.gauge], [balance.health, 'idle', 0]);
  knockOut(round, a);
  assert.deepEqual(round.wins, [1, 1]);
  assert.equal(round.winner, null);
  knockOut(round, b);
  assert.equal(round.phase, 'done');
  assert.equal(round.winner, 0);
  round.step();
  assert.equal(round.phase, 'done');
});

test('라운드: 시작 전과 끝난 뒤의 입력은 무시한다', () => {
  const masher = { command: () => makeCommand({ pressed: ['light'], held: ['right'] }), reset() {} };
  const { round, a, b } = setup(masher);
  const x = a.x;
  for (let i = 0; i < balance.introFrames - 1; i++) round.step();
  assert.deepEqual([a.x, a.state, round.phase], [x, 'idle', 'intro']);
  fight(round);
  until(round, () => a.state === 'attack', 10);
  b.health = 0;
  b.enter('ko');
  until(round, () => round.phase === 'outro', 2);
  until(round, () => a.state === 'win', balance.outroFrames);
});

test('라운드: 시간이 끝나면 체력이 많은 쪽이 이기고, 같으면 무승부로 한 판 더 한다', () => {
  const { round, a, b } = setup();
  fight(round);
  assert.equal(round.secondsLeft, balance.gameSeconds);
  a.health -= 1;
  assert.equal(until(round, () => round.phase === 'outro'), balance.gameSeconds * 60);
  assert.deepEqual(round.result, { winner: 1, reason: 'time' });
  until(round, () => round.game === 2);
  fight(round);
  until(round, () => round.phase === 'outro');
  assert.equal(round.result.winner, null);
  assert.deepEqual([a.health, b.health], [a.maxHealth, b.maxHealth]);
  until(round, () => round.game === 3);
  assert.deepEqual(round.wins, [0, 1]);
});

test('라운드: 최대 체력이 다르면 시간이 끝났을 때 남은 비율로 비교한다', () => {
  const { round, a, b } = setup(idle(), idle(), { ...kona, health: 9000 });
  fight(round);
  a.health = a.maxHealth * 0.6;
  b.health = b.maxHealth * 0.5; // 남은 양은 더 많지만 비율은 낮다
  assert.ok(b.health > a.health);
  round.timeLeft = 1;
  round.step();
  assert.deepEqual(round.result, { winner: 0, reason: 'time' });
});

test('라운드: 컷인으로 멈춘 동안에는 시간이 흐르지 않고, 승패가 정해지면 더 맞지 않는다', () => {
  const special = { command: () => makeCommand({ pressed: ['special'] }), reset() {} };
  const { round, a, b } = setup(special);
  fight(round);
  a.addGauge(100);
  until(round, () => round.battle.freeze > 0, 5);
  const { timeLeft } = round;
  until(round, () => round.battle.freeze === 0);
  assert.equal(round.timeLeft, timeLeft);
  round.timeLeft = 1;
  a.x = b.x - 1;
  round.step();
  assert.equal(round.phase, 'outro');
  for (let i = 0; i < 100; i++) round.step();
  assert.equal(b.health, b.maxHealth);
});

test('라운드: 둘이 동시에 쓰러지면 무승부다', () => {
  const { round, a, b } = setup();
  fight(round);
  for (const fighter of [a, b]) {
    fighter.health = 0;
    fighter.enter('ko');
  }
  until(round, () => round.game === 2);
  assert.deepEqual(round.wins, [0, 0]);
});

// 판을 하나씩 끝내면서 나온 대사 { side, situation }를 모은다. null이면 대사 없이 넘어간 판이다.
function talksOf(losers) {
  const { round, a, b } = setup();
  const talks = losers.map((loser) => {
    fight(round);
    const fighters = loser === 'both' ? [a, b] : [[a, b][loser]];
    for (const fighter of fighters) {
      fighter.health = 0;
      fighter.enter('ko');
    }
    const { game } = round;
    let talk = null;
    until(round, () => {
      if (round.phase === 'talk') talk = round.talk;
      return round.game > game || round.phase === 'done';
    });
    return talk;
  });
  assert.equal(round.talk, null);
  return talks;
}

test('대사: 다음 판이 남았을 때만 진 쪽이 말한다', () => {
  const behind = (side) => ({ side, situation: 'behind' });
  const even = (side) => ({ side, situation: 'even' });
  assert.deepEqual(talksOf([1, 1]), [behind(1), null]); // 2:0
  assert.deepEqual(talksOf([0, 0]), [behind(0), null]); // 0:2
  assert.deepEqual(talksOf([1, 0, 1]), [behind(1), even(0), null]); // 2:1
  assert.deepEqual(talksOf([0, 1, 0]), [behind(0), even(1), null]); // 1:2
  assert.deepEqual(talksOf(['both', 0, 0]), [null, behind(0), null]); // 무승부에는 진 쪽이 없다
});

test('대사: 정해진 시간 뒤에 다음 판이 시작되고, 공격 키로 건너뛸 수 있다', () => {
  const talkLength = (button) => {
    const keys = { command: () => makeCommand({ pressed: button ? [button] : [] }), reset() {} };
    const { round, b } = setup(keys);
    fight(round);
    b.health = 0;
    b.enter('ko');
    until(round, () => round.phase === 'talk');
    return until(round, () => round.phase === 'intro');
  };
  assert.equal(talkLength(null), balance.talkFrames);
  assert.equal(talkLength('block'), balance.talkFrames);
  for (const button of ['light', 'heavy']) assert.equal(talkLength(button), balance.talkGuardFrames + 1);
});

test('대사: 한 판만 하는 대전에는 나오지 않는다', () => {
  const round = new Round(new Battle(swordsman, kona), [idle(), idle()], 1);
  fight(round);
  round.battle.fighters[0].health = 0;
  round.battle.fighters[0].enter('ko');
  until(round, () => {
    assert.notEqual(round.phase, 'talk');
    return round.phase === 'done';
  });
});

test('캠페인: 이기면 다음 상대로 가고, 네 번 이기면 클리어, 지면 끝이다', () => {
  const campaign = new Campaign(rounds, 'witch');
  const met = [];
  while (campaign.status === 'playing') {
    met.push(campaign.current.opponent);
    campaign.finishRound(true);
  }
  assert.deepEqual(met, ['kona', 'piyo', 'cawcaw', 'reindeer']);
  assert.equal(campaign.status, 'cleared');
  const lost = new Campaign(rounds, 'witch');
  lost.finishRound(true);
  lost.finishRound(false);
  assert.deepEqual([lost.status, lost.number], ['over', 2]);
});

test('데이터: 라운드의 상대와 무대, 고유 기술 이름이 서로 맞는다', () => {
  const common = ['light', 'heavy', 'special', 'guard', 'retreat', 'jump', 'wait', 'advance', 'ignore'];
  for (const { opponent, stage } of [...rounds, challenge]) {
    assert.ok(resourceList.includes(stages[stage].model), stage);
    const { fighter, skills = {}, threat, shot = {}, counter, punish, neutral, mid = {}, far = {}, rage = {} } = opponentData[opponent];
    assert.ok(fighterData[fighter], fighter);
    for (const weights of [threat, shot, counter, punish, neutral, mid, far, rage.neutral ?? {}, rage.mid ?? {}]) {
      for (const name of Object.keys(weights)) assert.ok(common.includes(name) || skills[name], name);
    }
  }
});

test('보스: 체력이 절반 이하가 되면 격노해 게이지가 차고 필살기를 쓴다', () => {
  const cpu = new CpuPlayer(opponentData.reindeer, 3);
  const { round, b } = setup(idle(), cpu, reindeer);
  fight(round);
  const events = [];
  const step = () => {
    round.step();
    events.push(...round.battle.events.map((e) => e.type));
  };
  for (let i = 0; i < 60; i++) step();
  assert.ok(!events.includes('rage') && !events.includes('special'));
  round.battle.fighters[0].health = round.battle.fighters[0].maxHealth;
  b.health = b.maxHealth * reindeer.rage.healthRate;
  for (let i = 0; i < 200 && !events.includes('special'); i++) step();
  assert.equal(events.filter((type) => type === 'rage').length, 1);
  assert.ok(events.includes('special'));
});

// 거리와 상관없이 자기 고유 기술을 실제로 쓰는지 본다.
for (const [id, names] of [
  ['piyo', ['triple_thrust']],
  ['cawcaw', ['dash_strike', 'feather_shot']],
  ['reindeer', ['dash_strike', 'ice_shot']],
]) {
  test(`${fighterData[id].name}는 고유 기술을 쓴다`, () => {
    const used = new Set();
    for (let seed = 1; seed <= 10; seed++) {
      const walker = { command: ({ frame }) => makeCommand({ held: [frame % 200 < 100 ? 'left' : 'right'] }), reset() {} };
      const { round, b } = setup(walker, new CpuPlayer(opponentData[id], seed), fighterData[id]);
      until(round, () => {
        if (b.move) used.add(b.moveId);
        return round.phase === 'outro';
      });
    }
    for (const name of names) assert.ok(used.has(name), `${name}: ${[...used]}`);
  });
}
