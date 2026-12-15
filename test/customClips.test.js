import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import customClips from '../src/data/customClips.json' with { type: 'json' };
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import { createClip } from '../src/render/customClips.js';

const { sword_thrust: thrust } = customClips;
const bones = [...new Set(thrust.keys.flatMap((key) => Object.keys(key.bones)))];
const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.2, 0.3));
const base = new THREE.AnimationClip(thrust.base, 2.5, [
  new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 1], [0, 0.67, 0, 0, 5, 0]),
  ...bones.map(
    (bone) =>
      new THREE.QuaternionKeyframeTrack(
        `mixamorig${bone}.quaternion`, [0, 1], [...rest.toArray(), 0, 0, 0, 1],
      ),
  ),
]);

test('찌르기는 0.833초이고, 타격 시점이 키 자세와 일치한다', () => {
  const clip = createClip('sword_thrust', thrust, [base]);
  const { light } = fighterData.swordsman.moves;
  assert.equal(clip.duration, 0.833);
  assert.equal(light.clip, clip.name);
  assert.ok(thrust.keys.some((key) => key.time === light.clipHitTime));
  assert.ok(clip.validate());
});

test('직접 만든 동작은 기준 자세에서 시작해 기준 자세로 끝난다', () => {
  const clip = createClip('sword_thrust', thrust, [base]);
  for (const track of clip.tracks.filter((t) => t.name.endsWith('.quaternion'))) {
    for (const values of [track.values.slice(0, 4), track.values.slice(-4)]) {
      assert.ok(rest.angleTo(new THREE.Quaternion().fromArray(values)) < 1e-3, track.name);
    }
  }
});

test('기준 동작이나 뼈 이름이 틀리면 알려 준다', () => {
  assert.throws(() => createClip('x', { ...thrust, base: 'none' }, [base]), /none/);
  const keys = [{ time: 0.1, bones: { Tail: [0, 0, 0] } }];
  assert.throws(() => createClip('x', { ...thrust, keys }, [base]), /Tail/);
});
