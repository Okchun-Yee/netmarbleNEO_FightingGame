// M1: 소드맨 대 허수아비 연습 화면
import fighterData from './data/fighters.json' with { type: 'json' };
import { Keyboard } from './core/input.js';
import { Loop } from './core/loop.js';
import { Battle } from './game/battle.js';
import { Training } from './game/training.js';
import { DebugView } from './render/debugView.js';
import { FighterView } from './render/fighterView.js';
import { loadModel } from './render/resources.js';
import { SceneView } from './render/scene.js';
import { Hud } from './ui/hud.js';

const { swordsman } = fighterData;

const battle = new Battle(swordsman, swordsman);
const training = new Training();
const keyboard = new Keyboard();

const view = new SceneView();
const model = await loadModel(swordsman.model);
const fighterViews = [
  new FighterView(model, swordsman),
  new FighterView(model, swordsman, { tint: 0x8a8f9c }),
];
view.scene.add(...fighterViews.map((v) => v.object));
const debugView = new DebugView(view.scene);
const hud = new Hud([swordsman.name, '허수아비']);

const loop = new Loop(
  () => {
    battle.step([keyboard.read(), training.command(battle)]);
    if (training.shouldReset(battle)) battle.reset();
  },
  (alpha, dt) => {
    battle.fighters.forEach((fighter, i) => fighterViews[i].update(fighter, alpha, dt));
    hud.update(battle.fighters);
    debugView.update(battle, training, loop.paused);
    view.render(...fighterViews.map((v) => v.object.position));
  },
);

const debugKeys = {
  F2: () => debugView.toggle(),
  KeyT: () => training.nextMode(),
  KeyR: () => battle.reset(),
  KeyP: () => (loop.paused = !loop.paused),
  Period: () => loop.paused && loop.stepOnce(),
};
addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.repeat && event.code !== 'Period') return;
  debugKeys[event.code]?.();
});

loop.start();
