import balance from './data/balance.json' with { type: 'json' };
import challenge from './data/challenge.json' with { type: 'json' };
import fighters from './data/fighters.json' with { type: 'json' };
import lines from './data/lines.json' with { type: 'json' };
import opponents from './data/opponents.json' with { type: 'json' };
import players from './data/players.json' with { type: 'json' };
import resourceList from './data/resources.json' with { type: 'json' };
import rounds from './data/rounds.json' with { type: 'json' };
import stages from './data/stages.json' with { type: 'json' };
import tutorial from './data/tutorial.json' with { type: 'json' };
import { SoundPlayer } from './audio/soundPlayer.js';
import { Keyboard } from './core/input.js';
import { Loop } from './core/loop.js';
import { Flow } from './flow.js';
import { CpuPlayer } from './game/ai/cpu.js';
import { DUMMY_MODES, Training } from './game/training.js';
import { DamageNumbers, loadGlyphs } from './render/damageNumbers.js';
import { DebugView } from './render/debugView.js';
import { MarkerView } from './render/marker.js';
import { MatchView } from './render/matchView.js';
import { loadBytes, loadImage, loadModel } from './render/resources.js';
import { SceneView } from './render/scene.js';
import { StageView } from './render/stage.js';
import { loadSheets, VfxView } from './render/vfx.js';
import { Cutin } from './ui/cutin.js';
import { Hud } from './ui/hud.js';
import { Menu } from './ui/menu.js';
import { PauseScreen } from './ui/pause.js';
import { Screens } from './ui/screens.js';
import { Speech } from './ui/speech.js';
import { TutorialPanel } from './ui/tutorialPanel.js';
import { MutedBadge } from './ui/volume.js';

const NUMBER_SHEET = 'damage_numbers'; // 이펙트가 아니라 글자를 모아 둔 시트

const loading = document.querySelector('#loading');

// 모델과 이미지를 모두 읽는 동안 진행률을 보여 준다.
async function loadAll() {
  const models = new Map();
  const images = new Map();
  const soundFiles = new Map();
  const tasks = resourceList.flatMap((path) => {
    if (path.endsWith('.glb')) return [loadModel(path).then((model) => models.set(path, model))];
    if (path.endsWith('.webp')) return [loadImage(path).then((image) => images.set(path, image))];
    if (path.endsWith('.wav')) return [loadBytes(path).then((bytes) => soundFiles.set(path.split('/').at(-1).slice(0, -'.wav'.length), bytes))];
    return [];
  });
  const sheetNames = resourceList
    .filter((path) => path.startsWith('VFX/') && path.endsWith('.png'))
    .map((path) => path.slice('VFX/'.length, -'.png'.length))
    .filter((name) => name !== NUMBER_SHEET);
  const sheets = loadSheets(sheetNames);
  const glyphs = loadGlyphs(NUMBER_SHEET);
  tasks.push(sheets, glyphs);

  let finished = 0;
  for (const task of tasks) {
    task.then(() => loading.style.setProperty('--done', `${(++finished / tasks.length) * 100}%`), () => {});
  }
  await Promise.all(tasks);
  const sound = new SoundPlayer();
  await sound.load(soundFiles);
  return { models, images, sound, sheets: await sheets, glyphs: await glyphs };
}

function start({ models, images, sound, sheets, glyphs }) {
  const portraits = {};
  for (const { name, moves } of Object.values(fighters)) {
    if (moves.special?.cutin) portraits[name] = images.get(moves.special.cutin).cloneNode();
  }

  const scene = new SceneView();
  const hud = new Hud();
  const matchView = new MatchView(
    {
      scene,
      stage: new StageView(scene.scene, stages, models),
      vfx: new VfxView(scene.scene, sheets),
      numbers: new DamageNumbers(scene.scene, glyphs),
      hud,
      cutin: new Cutin(portraits),
      marker: new MarkerView(scene.scene),
    },
    models,
  );
  const speech = new Speech(lines, images, fighters);
  const menu = new Menu(sound);
  const flow = new Flow(
    { fighters, opponents, players, rounds, challenge, stages, tutorial },
    {
      matchView,
      hud,
      menu,
      screens: new Screens(menu, images, fighters, players, challenge),
      pauseScreen: new PauseScreen(menu, fighters, players, sound),
      tutorialPanel: new TutorialPanel(),
      speech,
      sound,
    },
    new Keyboard(),
  );
  // 디버그 표시와 치트 키는 개발 서버에만 있다. __DEV__는 tools/build.mjs가 정한다.
  const debugView = __DEV__ ? new DebugView(scene.scene) : null;
  const mutedBadge = new MutedBadge();
  const loop = new Loop(
    () => flow.step(),
    (alpha, dt) => {
      debugView?.update(flow.round, loop.paused);
      flow.render(alpha, dt);
      mutedBadge.update(sound);
    },
  );
  if (__DEV__) setupDebugKeys(flow, loop, debugView);

  flow.showTitle();
  loop.start();
}

// F2로 디버그 표시를 켠 동안에만 동작하는 키. T로 상대와 허수아비를 돌려 가며 고른다.
function setupDebugKeys(flow, loop, debugView) {
  window.debug = { flow, loop }; // 브라우저 콘솔에서 상태를 보고 바꿀 때 쓴다.
  const matchups = [
    ...[...rounds, challenge].map(({ opponent, stage }) => ({
      opponent: fighters[opponent],
      stage,
      create: () => new CpuPlayer(opponents[opponent]),
    })),
    ...Object.keys(DUMMY_MODES).map((mode) => ({
      opponent: { ...fighters.swordsman, name: '허수아비' },
      stage: 'evermore',
      tint: 0x8a8f9c,
      create: () => new Training(mode),
    })),
  ];
  let playerId = 'swordsman';
  let index = 0;

  const restart = () => {
    flow.startCampaign(playerId);
    flow.campaign.index = Math.min(index, rounds.length - 1);
    const { create, ...matchup } = matchups[index];
    flow.prepare({ ...matchup, controller: create() });
    flow.fight();
  };
  const keys = {
    Digit1: () => ((playerId = 'swordsman'), restart()),
    Digit2: () => ((playerId = 'witch'), restart()),
    KeyT: () => ((index = (index + 1) % matchups.length), restart()),
    KeyR: restart,
    KeyG: () => flow.round.battle.fighters[0].addGauge(balance.gaugeMax),
    KeyK: () => (flow.round.battle.fighters[1].health = 1),
    KeyP: () => (loop.paused = !loop.paused),
    Period: () => loop.paused && loop.stepOnce(),
  };
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.repeat && event.code !== 'Period') return;
    if (event.code === 'F2') debugView.toggle();
    else if (debugView.visible) keys[event.code]?.();
  });
}

try {
  start(await loadAll());
  loading.remove();
} catch (error) {
  loading.classList.add('failed');
  loading.querySelector('p').textContent = `게임을 불러오지 못했습니다. ${error.message}`;
  throw error;
}
