import test from 'node:test';
import assert from 'node:assert/strict';
import effects from '../src/data/effects.json' with { type: 'json' };
import fighters from '../src/data/fighters.json' with { type: 'json' };
import resourceList from '../src/data/resources.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Battle } from '../src/game/battle.js';
import { moveKind } from '../src/game/moves.js';
import { CameraImpact, impactOf, numberPose } from '../src/render/impact.js';

const NONE = makeCommand();
const { camera, number } = effects;

// 왼쪽 캐릭터가 첫 프레임에 누르고, 오른쪽은 held를 유지한다. 첫 타격 이벤트를 돌려준다.
function strike(data, button, { distance = 1, gauge = 0, block = false, frames = 120 } = {}) {
  const battle = new Battle(data, fighters.swordsman);
  const [a, b] = battle.fighters;
  a.reset(-distance / 2, 1);
  b.reset(distance / 2, -1);
  a.addGauge(gauge);
  const guard = block ? makeCommand({ held: ['block'] }) : NONE;
  for (let i = 0; i < frames; i++) {
    battle.step([i === 0 ? makeCommand({ pressed: [button] }) : NONE, guard]);
    const event = battle.events.find((e) => e.damage > 0);
    if (event) return { event, a, b };
  }
  throw new Error('맞지 않음');
}

test('데미지 숫자 색: 약공격 흰색, 강공격 노란색, 특수공격 빨간색', () => {
  const colors = { light: 'white', heavy: 'gold', special: 'red' };
  for (const id of ['swordsman', 'witch']) {
    for (const [button, color] of Object.entries(colors)) {
      const { event, a } = strike(fighters[id], button, { distance: 1.2, gauge: 100, frames: 200 });
      assert.equal(impactOf(event, a).color, color, `${id} ${button}`);
    }
  }
});

test('기술의 세기: 콤보는 마지막에 누른 버튼을 따른다', () => {
  const kinds = (id) => Object.fromEntries(Object.keys(fighters[id].moves).map((m) => [m, moveKind(fighters[id], m)]));
  assert.deepEqual(kinds('swordsman'), {
    light: 'light', heavy: 'heavy', jump_light: 'light', jump_heavy: 'heavy', sword_lll: 'light', sword_lhh: 'heavy',
    sword_hhh: 'heavy', sword_thrust_combo: 'heavy', parry_throw: 'heavy', special: 'special',
  });
  assert.equal(moveKind(fighters.witch, 'witch_charge_light'), 'light');
  assert.equal(moveKind(fighters.witch, 'witch_charge_heavy'), 'heavy');
  assert.equal(moveKind(fighters.relixx, 'judgement_blow'), 'heavy');
  for (const id of Object.keys(fighters)) for (const kind of Object.values(kinds(id))) assert.ok(effects.impact[kind]);
});

test('투사체는 쏜 뒤에 다른 행동을 해도 쏜 기술의 색으로 나온다', () => {
  const battle = new Battle(fighters.witch, fighters.swordsman);
  const [a, b] = battle.fighters;
  a.reset(-2, 1);
  b.reset(2, -1);
  let event;
  for (let i = 0; i < 200 && !event; i++) {
    battle.step([i === 0 ? makeCommand({ pressed: ['heavy'] }) : NONE, NONE]);
    if (battle.projectiles.length) a.enter('idle');
    event = battle.events.find((e) => e.damage > 0);
  }
  assert.equal(event.moveId, 'heavy');
});

test('같은 프레임에 서로 때려도 양쪽 모두 자기 기술의 색으로 나온다', () => {
  const battle = new Battle(fighters.swordsman, fighters.swordsman);
  const [a, b] = battle.fighters;
  a.reset(-0.5, 1);
  b.reset(0.5, -1);
  let hits = [];
  for (let i = 0; i < 60 && !hits.length; i++) {
    battle.step([0, 1].map(() => (i === 0 ? makeCommand({ pressed: ['light'] }) : NONE)));
    hits = battle.events.filter((e) => e.damage > 0);
  }
  assert.deepEqual(hits.map((e) => [e.moveId, impactOf(e, a).color]), [['light', 'white'], ['light', 'white']]);
});

test('피격이 타격보다 더 흔들리고, 카메라는 맞았을 때만 다가간다', () => {
  const { event, a, b } = strike(fighters.swordsman, 'heavy');
  const dealt = impactOf(event, a);
  const taken = impactOf(event, b);
  assert.ok(taken.shake > dealt.shake && dealt.shake > 0);
  assert.deepEqual([dealt.zoom, taken.zoom > 0], [0, true]);
  const blocked = strike(fighters.swordsman, 'heavy', { block: true });
  const guard = impactOf(blocked.event, blocked.b);
  assert.deepEqual([blocked.event.type, guard.flash, guard.zoom], ['block', 0, 0]);
  assert.deepEqual([taken.color, taken.opacity, guard.color, guard.opacity], ['gold', 1, 'white', 0.7]);
  assert.ok(guard.shake < taken.shake && guard.size < taken.size);
  assert.equal(impactOf({ ...event, type: 'parry', damage: 0 }, a), null);
});

test('데미지 숫자: 크게 튀어나와 제 크기로 돌아오고, 포물선을 그리다 사라진다', () => {
  const at = (time) => numberPose(time, 1);
  const { punch, life, arc } = number;
  assert.ok(at(0).scale < 1 && Math.abs(at(punch.rise).scale - punch.peak) < 1e-9);
  assert.ok(Math.abs(at(punch.settle).scale - 1) < 1e-9);
  const top = arc.vy / arc.gravity;
  assert.ok(at(top).y > at(top - 0.1).y && at(top).y > at(top + 0.1).y && at(top).x > 0);
  assert.equal(at(life), null);
});

test('카메라: 흔들림은 점점 줄어 원래 자리로 돌아오고, 약한 타격이 강한 흔들림을 덮지 않는다', () => {
  const impact = new CameraImpact();
  assert.deepEqual(impact.update(0.1), { x: 0, y: 0, zoom: 0 });
  impact.add({ shake: 0.2, zoom: 0.1 });
  const strong = impact.update(0);
  assert.ok(Math.abs(strong.x - 0.2) < 1e-9 && Math.abs(strong.zoom - 0.1) < 1e-9);
  impact.add({ shake: 0.01, zoom: 0 });
  assert.ok(impact.update(0).x > 0.19);
  assert.deepEqual(impact.update(Math.max(camera.shakeSeconds, camera.zoomSeconds)), { x: 0, y: 0, zoom: 0 });
});

test('데이터: 숫자 시트가 등록돼 있다', () => assert.ok(resourceList.includes('VFX/damage_numbers.png')));
