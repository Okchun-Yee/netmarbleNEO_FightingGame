import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { STEP } from '../core/loop.js';
import { createCustomClips } from './customClips.js';

const BLEND_SECONDS = 0.07;
// 완전한 옆모습(90도)보다 카메라 쪽으로 조금 돌려 얼굴이 보이게 한다.
const YAW = THREE.MathUtils.degToRad(75);

// Fighter 상태를 읽어 모델의 위치와 동작을 맞춘다. 로직에는 아무 영향도 주지 않는다.
export class FighterView {
  #current = null; // { action, spec }
  #previous = null;
  #blend = 1;
  #loopTime = 0;

  constructor(gltf, data, { tint } = {}) {
    this.data = data;
    const clips = [...gltf.animations, ...createCustomClips(gltf.animations)];
    this.clips = new Map(clips.map((clip) => [clip.name, withoutRootMotion(clip)]));

    const model = clone(gltf.scene);
    model.rotation.y = YAW;
    model.traverse((node) => {
      if (!node.isMesh) return;
      node.frustumCulled = false; // 스킨 메시는 동작에 따라 경계가 달라져 잘못 잘릴 수 있다.
      if (tint) {
        node.material = node.material.clone();
        node.material.color.multiply(new THREE.Color(tint));
      }
    });
    this.mixer = new THREE.AnimationMixer(model);

    // 좌우 반전은 회전이 아니라 거울 반전으로 해서 어느 쪽을 봐도 같은 면이 보이게 한다.
    this.object = new THREE.Group();
    this.object.add(model);
  }

  update(fighter, alpha, dt) {
    this.object.position.set(
      THREE.MathUtils.lerp(fighter.prevX, fighter.x, alpha),
      THREE.MathUtils.lerp(fighter.prevY, fighter.y, alpha),
      0,
    );
    this.object.scale.x = fighter.facing;

    const spec = fighter.move
      ? { name: fighter.move.clip }
      : this.data.clips[fighter.state];
    if (spec.name !== this.#current?.name) this.#play(spec.name);

    const frame = Math.max(0, fighter.stateFrame - 1 + alpha);
    this.#current.action.time = this.#clipTime(fighter, spec, frame, dt);

    this.#blend = Math.min(1, this.#blend + dt / BLEND_SECONDS);
    this.#current.action.setEffectiveWeight(this.#blend);
    this.#previous?.action.setEffectiveWeight(1 - this.#blend);
    this.mixer.update(0);
  }

  #play(name) {
    const clip = this.clips.get(name);
    if (!clip) throw new Error(`모델에 없는 동작입니다 (fighters.json 확인): ${name}`);
    this.#previous?.action.stop();
    this.#previous = this.#current;
    this.#current = { name, action: this.mixer.clipAction(clip).reset().play() };
    this.#blend = this.#previous ? 0 : 1;
    this.#loopTime = 0;
  }

  // 재생 위치는 로직 프레임에서 계산한다. 그래서 판정과 동작이 어긋나지 않는다.
  #clipTime(fighter, spec, frame, dt) {
    const { duration } = this.clips.get(spec.name);

    if (fighter.move) {
      const { startup, clipHitTime } = fighter.move;
      const time =
        frame < startup
          ? (frame / startup) * clipHitTime
          : clipHitTime + (frame - startup) * STEP;
      return Math.min(time, duration);
    }

    const speed = spec.speed ?? 1;
    if (spec.loop) {
      const backward = fighter.vx * fighter.facing < 0;
      this.#loopTime += (backward && fighter.state === 'walk' ? -dt : dt) * speed;
      return THREE.MathUtils.euclideanModulo(this.#loopTime, duration);
    }

    // from에서 to까지 재생하고 멈춘다. from > to면 거꾸로 재생한다.
    const { from, to } = spec;
    const progress = Math.min(frame * STEP * speed, Math.abs(to - from));
    return from + Math.sign(to - from) * progress;
  }
}

// 수평 루트 이동을 없앤다. 위치는 로직이 정하고, 앉거나 쓰러지는 높이 변화만 남긴다.
function withoutRootMotion(source) {
  const clip = source.clone();
  const hips = clip.tracks.find((track) => track.name === 'mixamorigHips.position');
  for (let i = 0; i < hips.values.length; i += 3) {
    hips.values[i] = 0;
    hips.values[i + 2] = 0;
  }
  return clip;
}
