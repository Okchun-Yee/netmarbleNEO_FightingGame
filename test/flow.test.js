import test from 'node:test';
import assert from 'node:assert/strict';
import fighters from '../src/data/fighters.json' with { type: 'json' };
import lines from '../src/data/lines.json' with { type: 'json' };
import opponents from '../src/data/opponents.json' with { type: 'json' };
import players from '../src/data/players.json' with { type: 'json' };
import resourceList from '../src/data/resources.json' with { type: 'json' };
import rounds from '../src/data/rounds.json' with { type: 'json' };
import stages from '../src/data/stages.json' with { type: 'json' };
import tutorial from '../src/data/tutorial.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Flow } from '../src/flow.js';
import { keyOf } from '../src/ui/moveList.js';

// 화면을 그리는 대신 어떤 화면이 열렸고 무엇을 고를 수 있는지만 기록한다.
function setup({ firstRun = false } = {}) {
  const saved = new Map(firstRun ? [] : [['project-f', '{"tutorial":true}']]);
  const localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true });
  const listeners = {};
  globalThis.addEventListener = (type, listener) => (listeners[type] = listener);
  const shown = { name: null, choices: null };
  const screens = new Proxy({}, { get: (_, name) => (choices) => Object.assign(shown, { name, choices }) });
  const pauseScreen = { open: (_, choices) => Object.assign(shown, { name: 'pause', choices }) };
  const menu = { isOpen: false, close() {} };
  const tutorialPanel = { hide() {}, update() {} };
  const speech = { update() {} };
  const matchView = { start() {}, observe() {}, render() {} };
  const keyboard = { command: () => makeCommand(), reset() {} };
  const flow = new Flow(
    { fighters, opponents, players, rounds, stages, tutorial },
    { matchView, hud: {}, menu, screens, pauseScreen, tutorialPanel, speech },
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

test('흐름: 게임 오버에서 다시 도전하면 진 라운드의 첫 판부터 이어서 한다', () => {
  const { flow, shown } = setup();
  flow.startCampaign('witch');
  shown.choices.start();
  playRound(flow, 1);
  shown.choices.next();
  shown.choices.start();
  playRound(flow, 0);
  assert.equal(shown.name, 'gameOver');
  const { frames } = flow.campaign;
  shown.choices.retry();
  assert.equal(shown.name, 'intro');
  assert.equal(shown.choices.tip, rounds[1].tips[1]); // 진 만큼 공략이 자세해진다.
  shown.choices.start();
  assert.equal(flow.campaign.number, 2);
  assert.equal(flow.round.battle.fighters[0].data.name, '위치');
  assert.deepEqual([flow.round.wins, flow.round.game], [[0, 0], 1]);
  playRound(flow, 1);
  assert.equal(shown.name, 'result');
  assert.equal(flow.campaign.number, 3);
  assert.ok(flow.campaign.frames > frames);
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

test('흐름: 첫 실행이면 튜토리얼부터 하고, 마치면 다음부터 바로 시작한다', () => {
  const { flow, shown, listeners } = setup({ firstRun: true });
  shown.choices.start();
  assert.deepEqual([flow.mode, flow.hud.visible], ['fight', true]);
  for (const { id } of tutorial.steps) {
    flow.step();
    assert.equal(flow.tutorial.current.id, id);
    listeners.keydown({ code: 'Enter' }); // 건너뛰기
  }
  flow.step();
  assert.equal(shown.name, 'tutorialDone');
  shown.choices.next();
  assert.equal(shown.name, 'select');
  shown.choices.back();
  shown.choices.start();
  assert.equal(shown.name, 'select');
  shown.choices.back();
  shown.choices.tutorial(); // 타이틀에서 다시 할 수 있다.
  assert.equal(flow.tutorial.current.id, 'move');
});

test('흐름: 튜토리얼의 마지막 단계는 진짜 대전이고, 져도 끝난다', () => {
  const { flow, shown, listeners } = setup({ firstRun: true });
  flow.startTutorial();
  while (flow.tutorial.current.id !== 'spar') listeners.keydown({ code: 'Enter' });
  flow.step();
  assert.equal(flow.round.gamesToWin, 1);
  knockOut(flow, 0);
  assert.equal(shown.name, 'tutorialDone');
});

test('흐름: 튜토리얼 중에 멈추면 바로 끝낼 수 있다', () => {
  const { flow, shown, listeners } = setup({ firstRun: true });
  flow.startTutorial();
  listeners.keydown({ code: 'Escape' });
  assert.equal(shown.name, 'pause');
  shown.choices.resume();
  assert.equal(flow.tutorial.current.id, 'move');
  listeners.keydown({ code: 'Escape' });
  shown.choices.skip();
  assert.equal(shown.name, 'tutorialDone');
});

test('흐름: 같은 상대에게 연속으로 지면 공략이 자세해지고, 이기면 처음으로 돌아간다', () => {
  const { flow, shown } = setup();
  const { tips } = rounds[0];
  const play = (loser) => {
    flow.startCampaign('swordsman');
    const { tip } = shown.choices;
    shown.choices.start();
    playRound(flow, loser);
    return tip;
  };
  assert.equal(play(0), tips[0]);
  assert.equal(shown.choices.tip, tips[1]); // 게임 오버 화면
  assert.equal(play(0), tips[1]);
  assert.equal(play(0), tips[2]);
  assert.equal(play(1), tips[2]);
  assert.equal(play(1), tips[0]);
});

test('데이터: 화면에 쓰는 초상과 콤보 설명이 모두 있다', () => {
  const portraits = [
    ...rounds.map(({ portrait }) => portrait),
    ...Object.values(players).flatMap((player) => Object.values(player.portraits)),
  ];
  for (const path of portraits) assert.ok(resourceList.includes(path), path);
  for (const { intro, tips } of rounds) assert.ok(intro && tips.length === 3);
  for (const [id, player] of Object.entries(players)) {
    assert.ok(fighters[id].playable);
    for (const move of [...fighters[id].combos.map((combo) => combo.move), 'special']) {
      assert.ok(player.moves[move], `${id} ${move}`);
    }
  }
});

test('데이터: 싸우는 캐릭터마다 판 사이 대사와 초상이 있다', () => {
  for (const id of [...Object.keys(players), ...rounds.map(({ opponent }) => opponent)]) {
    const { portrait, behind, even } = lines[id];
    assert.ok(resourceList.includes(portrait), portrait);
    assert.ok(behind.length > 0 && even.length > 0, id);
  }
});

test('콤보 목록: 입력을 실제 키 이름으로 보여 준다', () => {
  assert.deepEqual(['L', 'back+H', 'fwd+H', 'hold:L', 'parry'].map(keyOf), ['Z', '뒤 + X', '앞 + X', 'Z 길게', '패링']);
});
