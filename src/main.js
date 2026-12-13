// 캐릭터로 상대 네 명과 차례로 싸운다. 타이틀과 메뉴 화면은 feature/ui에서 붙인다.
import balance from './data/balance.json' with { type: 'json' };
import fighterData from './data/fighters.json' with { type: 'json' };
import opponentData from './data/opponents.json' with { type: 'json' };
import resourceList from './data/resources.json' with { type: 'json' };
import rounds from './data/rounds.json' with { type: 'json' };
import stages from './data/stages.json' with { type: 'json' };
import { Keyboard } from './core/input.js';
import { Loop } from './core/loop.js';
import { CpuPlayer } from './game/ai/cpu.js';
import { Battle } from './game/battle.js';
import { Campaign } from './game/campaign.js';
import { Round } from './game/round.js';
import { DUMMY_MODES, Training } from './game/training.js';
import { DebugView } from './render/debugView.js';
import { MatchView } from './render/matchView.js';
import { loadImage, loadModel } from './render/resources.js';
import { SceneView } from './render/scene.js';
import { StageView } from './render/stage.js';
import { loadSheets, VfxView } from './render/vfx.js';
import { Cutin } from './ui/cutin.js';
import { Hud } from './ui/hud.js';

// 디버그 중에 T 키로 돌려 가며 고르는 상대. 캠페인 상대 다음에 허수아비가 나온다.
const DUMMIES = Object.keys(DUMMY_MODES).map((mode) => ({
  data: { ...fighterData.swordsman, name: '허수아비' },
  stage: 'evermore',
  tint: 0x8a8f9c,
  create: () => new Training(mode),
}));
const OPPONENTS = [
  ...rounds.map(({ opponent: id, stage }) => ({
    data: fighterData[opponentData[id].fighter],
    stage,
    create: () => new CpuPlayer(opponentData[id]),
  })),
  ...DUMMIES,
];

const sheetNames = resourceList
  .filter((path) => path.startsWith('VFX/') && path.endsWith('.png'))
  .map((path) => path.slice('VFX/'.length, -'.png'.length));

const models = new Map();
const portraits = {};
const [sheets] = await Promise.all([
  loadSheets(sheetNames),
  ...resourceList
    .filter((path) => path.endsWith('.glb'))
    .map(async (path) => models.set(path, await loadModel(path))),
  ...Object.values(fighterData).map(async ({ name, moves }) => {
    if (moves.special?.cutin) portraits[name] = await loadImage(moves.special.cutin);
  }),
]);

const keyboard = new Keyboard();
const scene = new SceneView();
const matchView = new MatchView(
  {
    scene,
    stage: new StageView(scene.scene, stages, models),
    vfx: new VfxView(scene.scene, sheets),
    hud: new Hud(),
    cutin: new Cutin(portraits),
  },
  models,
);
const debugView = new DebugView(scene.scene);

let campaign = new Campaign(rounds, 'swordsman');
let opponentIndex = 0;
let round;
let opponent;

function startRound() {
  const { data, stage, tint, create } = OPPONENTS[opponentIndex];
  opponent = create();
  round = new Round(new Battle(fighterData[campaign.playerId], data), [keyboard, opponent]);
  matchView.start(round, stage, { tint });
}

function startCampaign(playerId) {
  campaign = new Campaign(rounds, playerId);
  opponentIndex = 0;
  startRound();
}

function finishRound() {
  campaign.finishRound(round.winner === 0);
  if (campaign.status === 'playing') {
    opponentIndex = campaign.index;
    startRound();
  } else {
    startCampaign(campaign.playerId);
  }
}

const loop = new Loop(
  () => {
    round.step();
    matchView.observe();
    if (round.phase === 'done') finishRound();
  },
  (alpha, dt) => {
    debugView.update(round, opponent.label, loop.paused);
    matchView.render(alpha, dt);
  },
);

// F2로 디버그 표시를 켠 동안에만 동작하는 키
const debugKeys = {
  Digit1: () => startCampaign('swordsman'),
  Digit2: () => startCampaign('witch'),
  KeyT: () => {
    opponentIndex = (opponentIndex + 1) % OPPONENTS.length;
    startRound();
  },
  KeyG: () => round.battle.fighters[0].addGauge(balance.gaugeMax),
  KeyK: () => (round.battle.fighters[1].health = 1),
  KeyR: () => startRound(),
  KeyP: () => (loop.paused = !loop.paused),
  Period: () => loop.paused && loop.stepOnce(),
};

addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.repeat && event.code !== 'Period') return;
  if (event.code === 'F2') debugView.toggle();
  else if (debugView.visible) debugKeys[event.code]?.();
});

startRound();
loop.start();
