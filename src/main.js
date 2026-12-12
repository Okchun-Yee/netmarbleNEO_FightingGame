// M2: 소드맨·위치로 코나(CPU) 또는 허수아비와 싸우는 한 판. 타이틀과 라운드 진행은 M3에서 붙인다.
import fighterData from './data/fighters.json' with { type: 'json' };
import opponentData from './data/opponents.json' with { type: 'json' };
import resourceList from './data/resources.json' with { type: 'json' };
import balance from './data/balance.json' with { type: 'json' };
import { Keyboard } from './core/input.js';
import { Loop } from './core/loop.js';
import { CpuPlayer } from './game/ai/cpu.js';
import { Battle } from './game/battle.js';
import { DUMMY_MODES, Training } from './game/training.js';
import { DebugView } from './render/debugView.js';
import { FighterView } from './render/fighterView.js';
import { loadImage, loadModel } from './render/resources.js';
import { SceneView } from './render/scene.js';
import { loadSheets, VfxView } from './render/vfx.js';
import { Cutin } from './ui/cutin.js';
import { Hud } from './ui/hud.js';

const KO_RESET_FRAMES = 150;

// T 키로 돌려 가며 고르는 상대
const OPPONENTS = [
  ...Object.values(opponentData).map((personality) => ({
    data: fighterData[personality.fighter],
    create: () => new CpuPlayer(personality),
  })),
  ...Object.keys(DUMMY_MODES).map((mode) => ({
    data: { ...fighterData.swordsman, name: '허수아비' },
    tint: 0x8a8f9c,
    create: () => new Training(mode),
  })),
];

const sheetNames = resourceList
  .filter((path) => path.startsWith('VFX/') && path.endsWith('.png'))
  .map((path) => path.slice('VFX/'.length, -'.png'.length));

const models = new Map();
const portraits = {};
const [sheets] = await Promise.all([
  loadSheets(sheetNames),
  ...Object.values(fighterData).map(async ({ model, name, moves }) => {
    models.set(model, await loadModel(model));
    if (moves.special.cutin) portraits[name] = await loadImage(moves.special.cutin);
  }),
]);

const keyboard = new Keyboard();
const view = new SceneView();
const vfx = new VfxView(view.scene, sheets);
const debugView = new DebugView(view.scene);
const hud = new Hud();
const cutin = new Cutin(portraits);

let playerId = 'swordsman';
let opponentIndex = 0;
let battle;
let opponent;
let fighterViews = [];

function startMatch() {
  const player = fighterData[playerId];
  const { data, tint, create } = OPPONENTS[opponentIndex];
  battle = new Battle(player, data);
  opponent = create();

  view.scene.remove(...fighterViews.map((v) => v.object));
  fighterViews = [
    new FighterView(models.get(player.model), player),
    new FighterView(models.get(data.model), data, { tint }),
  ];
  view.scene.add(...fighterViews.map((v) => v.object));
  hud.setNames([player.name, data.name]);
  resetMatch();
}

function resetMatch() {
  battle.reset();
  opponent.reset();
  vfx.clear();
  cutin.hide();
}

const loop = new Loop(
  () => {
    battle.step([keyboard.read(), opponent.command(battle)]);
    vfx.observe(battle);
    hud.observe(battle);
    cutin.update(battle);
    if (battle.fighters.some((f) => f.state === 'ko' && f.stateFrame >= KO_RESET_FRAMES)) {
      resetMatch();
    }
  },
  (alpha, dt) => {
    // 컷인 동안에는 로직이 멈춰 있으므로 보간하지 않는다.
    const ratio = battle.freeze > 0 ? 1 : alpha;
    battle.fighters.forEach((fighter, i) => fighterViews[i].update(fighter, ratio, dt));
    vfx.update(ratio, dt);
    hud.update(battle);
    debugView.update(battle, opponent.label, loop.paused);
    view.render(...fighterViews.map((v) => v.object.position));
  },
);

const debugKeys = {
  F2: () => debugView.toggle(),
  Digit1: () => selectPlayer('swordsman'),
  Digit2: () => selectPlayer('witch'),
  KeyT: () => {
    opponentIndex = (opponentIndex + 1) % OPPONENTS.length;
    startMatch();
  },
  KeyG: () => battle.fighters[0].addGauge(balance.gaugeMax),
  KeyR: () => resetMatch(),
  KeyP: () => (loop.paused = !loop.paused),
  Period: () => loop.paused && loop.stepOnce(),
};

function selectPlayer(id) {
  playerId = id;
  startMatch();
}

addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.repeat && event.code !== 'Period') return;
  debugKeys[event.code]?.();
});

startMatch();
loop.start();
