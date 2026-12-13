import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { STEP } from '../core/loop.js';
import effects from '../data/effects.json' with { type: 'json' };
import { createCustomClips } from './customClips.js';

const BLEND_SECONDS = 0.07;
// 완전한 옆모습(90도)보다 카메라 쪽으로 조금 돌려 얼굴이 보이게 한다.
const YAW = THREE.MathUtils.degToRad(75);

// Fighter 상태를 읽어 모델의 위치와 동작을 맞춘다. 로직에는 아무 영향도 주지 않는다.
export class FighterView {
  #current = null; // { name, action, variant }
  #previous = null;
  #blend = 1;
  #loopTime = 0;
  #actionId = null;
  #materials = [];
  #flash = { strength: 0, time: 0, uniform: { value: 0 } };

  constructor(gltf, data, { tint } = {}) {
    this.data = data;
    const clips = [...gltf.animations, ...createCustomClips(usedClips(data), gltf.animations)];
    // 같은 동작이 이어질 때도 부드럽게 섞을 수 있도록 두 벌씩 둔다.
    this.clips = new Map(
      clips.map((clip) => [clip.name, [withoutRootMotion(clip), withoutRootMotion(clip)]]),
    );

    const model = clone(gltf.scene);
    model.rotation.y = YAW;
    model.traverse((node) => {
      if (node.name.startsWith('weapon_')) {
        node.visible = data.weapons.some((weapon) => node.name.startsWith(weapon));
      }
      if (!node.isMesh) return;
      node.frustumCulled = false; // 스킨 메시는 동작에 따라 경계가 달라져 잘못 잘릴 수 있다.
      node.material = flashable(node.material, this.#flash.uniform);
      if (tint) node.material.color.multiply(new THREE.Color(tint));
      this.#materials.push(node.material);
    });
    this.model = model;
    this.mixer = new THREE.AnimationMixer(model);

    // 좌우 반전은 회전이 아니라 거울 반전으로 해서 어느 쪽을 봐도 같은 면이 보이게 한다.
    this.object = new THREE.Group();
    this.object.add(model);
  }

  // 맞은 순간 몸 전체가 번쩍인다.
  flash(strength) {
    if (strength > 0) Object.assign(this.#flash, { strength, time: 0 });
  }

  dispose() {
    for (const material of this.#materials) material.dispose();
  }

  update(fighter, alpha, dt) {
    const { strength, time, uniform } = this.#flash;
    uniform.value = strength * Math.max(0, 1 - time / effects.flash.seconds);
    this.#flash.time += dt;

    this.object.position.set(
      THREE.MathUtils.lerp(fighter.prevX, fighter.x, alpha),
      THREE.MathUtils.lerp(fighter.prevY, fighter.y, alpha),
      0,
    );
    this.object.scale.x = fighter.facing;
    const frame = Math.max(0, fighter.stateFrame - 1 + alpha);
    this.model.position.y = liftHeight(fighter.move, frame);

    const { move, landedAt } = fighter;
    const landed = landedAt !== null;
    const prelude = preludeAt(move, frame);
    const spec = landed
      ? move.landClip
      : move
        ? { name: (prelude ?? move).clip }
        : this.data.clips[fighter.state];
    const newMove = move && fighter.actionId !== this.#actionId;
    if (spec.name !== this.#current?.name || newMove) this.#play(spec.name);
    this.#actionId = fighter.actionId;

    this.#current.action.time = landed
      ? this.#clipTime(null, spec, frame - landedAt, dt)
      : this.#clipTime(fighter, spec, frame, dt);

    this.#blend = Math.min(1, this.#blend + dt / BLEND_SECONDS);
    this.#current.action.setEffectiveWeight(this.#blend);
    this.#previous?.action.setEffectiveWeight(1 - this.#blend);
    this.mixer.update(0);
  }

  #play(name) {
    const variants = this.clips.get(name);
    if (!variants) throw new Error(`모델에 없는 동작입니다 (fighters.json 확인): ${name}`);
    const last = this.#current;
    const variant = last?.name === name ? 1 - last.variant : 0;
    const action = this.mixer.clipAction(variants[variant]);
    if (this.#previous && this.#previous.action !== action) this.#previous.action.stop();
    this.#previous = last;
    this.#current = { name, variant, action: action.reset().play() };
    this.#blend = this.#previous ? 0 : 1;
    this.#loopTime = 0;
  }

  // 재생 위치는 로직 프레임에서 계산한다. 그래서 판정과 동작이 어긋나지 않는다.
  // fighter가 null이면 기술이 아니라 spec의 구간만 재생한다.
  #clipTime(fighter, spec, frame, dt) {
    const [{ duration }] = this.clips.get(spec.name);

    if (fighter?.move) {
      const { startup, clipHitTime, clipSpeed = 1, clipLoop, clipKeys, prelude } = fighter.move;
      if (preludeAt(fighter.move, frame)) return (frame * STEP * (prelude.speed ?? 1)) % duration;
      if (clipLoop) return (frame * STEP) % duration;
      if (clipKeys) return Math.min(interpolate(clipKeys, frame), duration);
      const begin = prelude?.frames ?? 0; // 앞 동작(돌진 달리기 등)이 끝난 뒤부터 센다.
      const time =
        frame < startup
          ? ((frame - begin) / (startup - begin)) * clipHitTime
          : clipHitTime + (frame - startup) * STEP * clipSpeed;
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
    const progress = Math.min(Math.max(0, frame) * STEP * speed, Math.abs(to - from));
    return from + Math.sign(to - from) * progress;
  }
}

// 같은 모델을 쓰는 다른 캐릭터까지 번쩍이지 않도록 재질을 복사하고, 마지막 색을 섞는 값(uniform)을 넣는다.
const FLASH_COLOR = new THREE.Color(effects.flash.color);
function flashable(source, uniform) {
  const material = source.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.flash = uniform;
    shader.uniforms.flashColor = { value: FLASH_COLOR };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float flash;\nuniform vec3 flashColor;\nvoid main() {')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, flashColor, flash);');
  };
  return material;
}

// 본 동작 앞에 나오는 준비 동작(달리기, 웅크리기 등). 끝났거나 없으면 null
const preludeAt = (move, frame) => (move?.prelude && frame < move.prelude.frames ? move.prelude : null);

// keys: [[프레임, 동작 시간(초)], ...]. 같은 동작을 되감아 여러 번 찌르는 기술에 쓴다.
function interpolate(keys, frame) {
  const next = keys.findIndex(([at]) => at > frame);
  if (next < 0) return keys.at(-1)[1];
  const [[f0, t0], [f1, t1]] = [keys[next - 1], keys[next]];
  return THREE.MathUtils.mapLinear(frame, f0, f1, t0, t1);
}

// 공중 시전처럼 떠 있는 연출. 발동 중에 떠오르고 경직의 앞 절반 동안 내려온다. 판정 위치는 그대로다.
function liftHeight(move, frame) {
  if (!move?.lift) return 0;
  const { startup, active, recovery, lift } = move;
  const rise = THREE.MathUtils.smoothstep(frame, 0, startup);
  const fall = THREE.MathUtils.smoothstep(frame, startup + active, startup + active + recovery / 2);
  return lift * (rise - fall);
}

function usedClips({ moves, clips }) {
  const names = [
    ...Object.values(moves).flatMap(({ clip, landClip, prelude }) =>
      [clip, landClip?.name, prelude?.clip].filter(Boolean),
    ),
    ...Object.values(clips).map((clip) => clip.name),
  ];
  return [...new Set(names)];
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
