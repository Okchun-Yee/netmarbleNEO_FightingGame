import test from 'node:test';
import assert from 'node:assert/strict';
import fighters from '../src/data/fighters.json' with { type: 'json' };
import resourceList from '../src/data/resources.json' with { type: 'json' };
import sounds from '../src/data/sounds.json' with { type: 'json' };
import tutorialData from '../src/data/tutorial.json' with { type: 'json' };
import { BattleSounds } from '../src/audio/battleSounds.js';
import { normalGain, whoosh } from '../src/audio/samples.js';
import { makeCommand } from '../src/core/input.js';
import { Battle } from '../src/game/battle.js';
import { Round } from '../src/game/round.js';
import { Tutorial } from '../src/game/tutorial.js';

const NONE = makeCommand();

// 왼쪽이 presses의 [프레임, 버튼]대로 누르는 동안 난 소리를 [프레임, 이름]으로 모은다.
function listen(left, right, { distance = 1.1, presses = [[0, 'light']], held = [], gauge = 0, frames = 140 } = {}) {
  const battle = new Battle(left, right);
  const [a, b] = battle.fighters;
  a.reset(-distance / 2, 1);
  b.reset(distance / 2, -1);
  a.addGauge(gauge);
  const round = { battle, game: 1, phase: 'fight', secondsLeft: 99 };
  const sounds = new BattleSounds();
  const heard = [];
  sounds.observe(round);
  for (let i = 0; i < frames; i++) {
    const pressed = presses.filter(([frame]) => frame === i).map(([, button]) => button);
    battle.step([makeCommand({ pressed }), makeCommand({ held })]);
    for (const id of sounds.observe(round)) heard.push([i, id]);
  }
  return { heard, ids: heard.map(([, id]) => id) };
}

test('데이터: 소리 파일이 모두 등록돼 있고, 쓰지 않는 파일은 등록하지 않는다', () => {
  const files = Object.values(sounds.sounds).flatMap(({ files = [] }) => files.map((name) => `${sounds.folder}/${name}.wav`));
  assert.deepEqual([...new Set(files)].sort(), resourceList.filter((path) => path.endsWith('.wav')).sort());
  for (const [id, { files, noise }] of Object.entries(sounds.sounds)) assert.ok(files?.length || noise, id);
});

test('데이터: 투사체와 기술, 격노가 쓰는 소리가 모두 있다', () => {
  for (const { projectiles = {}, moves, rage } of Object.values(fighters)) {
    const used = [
      ...Object.values(projectiles).map(({ fall, sound, landSound }) => (fall ? landSound : sound)),
      ...Object.values(moves).flatMap(({ cue }) => (cue ? [cue.sound] : [])),
      ...(rage ? [rage.sound] : []),
    ];
    for (const id of used) assert.ok(sounds.sounds[id], String(id));
  }
});

test('공격: 판정 조금 전에 휘두르는 소리, 닿으면 세기에 맞는 타격음이 한 번씩 난다', () => {
  const { swordsman } = fighters;
  for (const kind of ['light', 'heavy']) {
    const { heard } = listen(swordsman, swordsman, { presses: [[0, kind]] });
    assert.deepEqual(heard.map(([, id]) => id), [`swing_${kind}`, `hit_${kind}`]);
    assert.ok(heard[0][0] < heard[1][0]);
  }
  assert.deepEqual(listen(swordsman, swordsman, { distance: 4 }).ids, ['swing_light']); // 빗나감
  assert.deepEqual(listen(swordsman, swordsman, { held: ['block'] }).ids.slice(0, 2), ['swing_light', 'block']);
});

test('특수공격: 컷인 소리는 멈춰 있는 동안 반복되지 않고, 쓰러지면 바닥에 닿는 소리가 난다', () => {
  const { ids } = listen(fighters.swordsman, fighters.swordsman, { presses: [[0, 'special']], gauge: 100, frames: 240 });
  assert.equal(ids.filter((id) => id === 'cutin').length, 1);
  assert.deepEqual(ids, ['cutin', 'swing_heavy', 'hit_special', 'fall']);
});

test('점프와 투사체: 뛰고 내릴 때, 쏠 때 소리가 난다', () => {
  assert.deepEqual(listen(fighters.witch, fighters.swordsman, { distance: 5, presses: [[0, 'up']] }).ids, ['jump', 'land']);
  assert.deepEqual(listen(fighters.witch, fighters.swordsman, { distance: 2.5 }).ids, ['shot_light', 'hit_light']);
});

test('진행: 시작, 남은 10초, KO, 대사에 소리가 나고 판이 바뀔 때 착지 소리는 나지 않는다', () => {
  const still = { command: () => NONE, reset() {} };
  const round = new Round(new Battle(fighters.swordsman, fighters.kona), [still, still]);
  const observer = new BattleSounds();
  const step = (until) => {
    const ids = [];
    for (let i = 0; i < 9999 && !until(); i++) {
      round.step();
      ids.push(...observer.observe(round));
    }
    return ids;
  };
  assert.deepEqual(step(() => round.phase === 'fight'), ['start']);
  round.timeLeft = 11 * 60;
  assert.deepEqual(step(() => round.phase === 'outro'), [...Array(10).fill('timer'), 'start']);
  step(() => round.phase === 'fight');
  const [a, b] = round.battle.fighters;
  b.health = 0;
  b.enter('ko');
  a.y = 3;
  assert.deepEqual(step(() => round.game === 3).filter((id) => id !== 'land'), ['ko', 'talk']);
});

test('튜토리얼: 단계를 해내면 소리가 난다', () => {
  let command = NONE;
  const keyboard = { command: () => command, reset() {} };
  const { swordsman } = fighters;
  const tutorial = new Tutorial(tutorialData, { player: swordsman, dummy: swordsman }, keyboard);
  const observer = new BattleSounds();
  const heard = [];
  tutorial.progress = Object.fromEntries(tutorial.current.goals.map(({ id, count }) => [id, count]));
  observer.observe(tutorial);
  for (let i = 0; i < 100; i++) {
    tutorial.step();
    heard.push(...observer.observe(tutorial));
  }
  assert.deepEqual(heard, ['goal']);
});

test('파형: 크기가 다른 소리를 같은 크기로 맞추되 최대치를 넘기지 않는다', () => {
  const tone = (level) => Float32Array.from({ length: 4410 }, (_, i) => level * Math.sin(i / 5));
  const loudness = (samples) => samples[0] * normalGain(tone(samples[0]), 44100, 0.3);
  assert.ok(Math.abs(loudness([0.1]) - loudness([0.8])) < 0.01);
  const click = new Float32Array(4410);
  click[10] = 0.5;
  assert.ok(Math.abs(normalGain(click, 44100, 0.3) * 0.5 - 0.95) < 1e-6);
  assert.equal(normalGain(new Float32Array(100), 44100, 0.3), 0);
});

test('파형: 휘두르는 소리는 조용하게 시작해 조용하게 끝난다', () => {
  const samples = whoosh({ seconds: 0.1, from: 500, to: 2000 }, 44100);
  const loudest = (from, to) => Math.max(...samples.slice(from, to).map(Math.abs));
  assert.equal(samples.length, 4410);
  assert.ok(samples.every(Number.isFinite));
  assert.ok(loudest(0, 100) < loudest(1800, 2600) && loudest(4310, 4410) < loudest(1800, 2600));
});
