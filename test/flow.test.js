import test from 'node:test';
import assert from 'node:assert/strict';
import fighters from '../src/data/fighters.json' with { type: 'json' };
import opponents from '../src/data/opponents.json' with { type: 'json' };
import players from '../src/data/players.json' with { type: 'json' };
import resourceList from '../src/data/resources.json' with { type: 'json' };
import rounds from '../src/data/rounds.json' with { type: 'json' };
import stages from '../src/data/stages.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Flow } from '../src/flow.js';
import { keyOf } from '../src/ui/moveList.js';

// 화면을 그리는 대신 어떤 화면이 열렸고 무엇을 고를 수 있는지만 기록한다.
function setup() {
  const listeners = {};
  globalThis.addEventListener = (type, listener) => (listeners[type] = listener);
  const shown = { name: null, choices: null };
  const screens = new Proxy({}, { get: (_, name) => (choices) => Object.assign(shown, { name, choices }) });
  const pauseScreen = { open: (_, choices) => Object.assign(shown, { name: 'pause', choices }) };
  const menu = { isOpen: false, close() {} };
  const matchView = { start() {}, observe() {}, render() {} };
  const keyboard = { command: () => makeCommand(), reset() {} };
  const flow = new Flow(
    { fighters, opponents, players, rounds, stages },
    { matchView, hud: {}, menu, screens, pauseScreen },
    keyboard,
  );
  flow.showTitle();
  return { flow, shown, listeners };
}

function knockOut(flow, side) {
  while (flow.round.phase !== 'fight') flow.step();
  const fighter = flow.round.battle.fighters[side];
  fighter.health = 0;
  fighter.enter('ko');
  const { game } = flow.round;
  while (flow.mode === 'fight' && flow.round.game === game) flow.step();
}

const playRound = (flow, loser) => {
  knockOut(flow, loser);
  knockOut(flow, loser);
};

test('흐름: 타이틀에서 네 라운드를 이기면 엔딩, 다시 타이틀로 돌아온다', () => {
  const { flow, shown } = setup();
  assert.deepEqual([shown.name, flow.mode], ['title', 'demo']);
  shown.choices.start();
  assert.equal(shown.name, 'select');
  shown.choices.choose('witch');
  for (let number = 1; number <= rounds.length; number++) {
    assert.equal(shown.name, 'intro');
    assert.equal(flow.campaign.number, number);
    assert.equal(flow.round.battle.fighters[0].data.name, '위치');
    assert.equal(flow.hud.visible, false);
    shown.choices.start();
    assert.deepEqual([flow.mode, flow.hud.visible], ['fight', true]);
    playRound(flow, 1);
    if (number < rounds.length) {
      assert.equal(shown.name, 'result');
      shown.choices.next();
    }
  }
  assert.equal(shown.name, 'ending');
  assert.ok(flow.campaign.frames > 0);
  shown.choices.title();
  assert.equal(shown.name, 'title');
});

test('흐름: 한 라운드를 지면 게임 오버다', () => {
  const { flow, shown } = setup();
  flow.startCampaign('swordsman');
  shown.choices.start();
  playRound(flow, 0);
  assert.equal(shown.name, 'gameOver');
  shown.choices.title();
  assert.equal(flow.mode, 'demo');
});

test('흐름: Esc나 창을 벗어나면 멈추고, 이어서 할 수 있다', () => {
  const { flow, shown, listeners } = setup();
  listeners.blur();
  assert.equal(shown.name, 'title'); // 대전 중이 아니면 일시정지하지 않는다.
  flow.startCampaign('swordsman');
  shown.choices.start();
  flow.step();
  listeners.keydown({ code: 'Escape' });
  assert.deepEqual([shown.name, flow.mode], ['pause', 'paused']);
  const { frame } = flow.round.battle;
  flow.step();
  assert.equal(flow.round.battle.frame, frame);
  shown.choices.resume();
  flow.step();
  assert.equal(flow.round.battle.frame, frame + 1);
});

test('데이터: 화면에 쓰는 초상과 콤보 설명이 모두 있다', () => {
  const portraits = [
    ...rounds.map(({ portrait }) => portrait),
    ...Object.values(players).flatMap((player) => Object.values(player.portraits)),
  ];
  for (const path of portraits) assert.ok(resourceList.includes(path), path);
  for (const { intro, tip } of rounds) assert.ok(intro && tip);
  for (const [id, player] of Object.entries(players)) {
    assert.ok(fighters[id].playable);
    for (const move of [...fighters[id].combos.map((combo) => combo.move), 'special']) {
      assert.ok(player.moves[move], `${id} ${move}`);
    }
  }
});

test('콤보 목록: 입력을 실제 키 이름으로 보여 준다', () => {
  assert.deepEqual(['L', 'back+H', 'fwd+H', 'hold:L', 'parry'].map(keyOf), ['Z', '뒤 + X', '앞 + X', 'Z 길게', '패링']);
});
