import effects from '../data/effects.json' with { type: 'json' };
import { moveKind } from '../game/moves.js';

const { impact, result, number, camera } = effects;

// 타격 하나를 얼마나 세게 보여 줄지 정한다. 데미지가 없는 사건(패링, 소환 등)이면 null
//   color 숫자 색, opacity 숫자 불투명도(막은 데미지만 낮다), size 글자 높이(m), shake 흔들림(m), zoom 다가가는 비율, flash 번쩍임(0~1)
export function impactOf({ type, attacker, defender, damage, moveId }, player) {
  if (!result[type] || !damage) return null;
  const { color, size, shake, zoom } = impact[moveKind(attacker.data, moveId)];
  const taken = defender === player; // 플레이어가 맞았는지. 맞으면 더 흔들리고 카메라가 다가간다.
  return {
    color: result[type].color ?? color,
    opacity: result[type].opacity ?? 1,
    size: size * result[type].size,
    shake: shake * result[type].shake * (taken ? camera.takenShake : 1),
    zoom: taken && type !== 'block' ? zoom : 0,
    flash: result[type].flash,
  };
}

// 데미지 숫자의 움직임. 크게 튀어나왔다가(birth punch) 제 크기로 돌아오며 포물선(arc)을 그린다.
// 투명도는 끝까지 그대로이고(text solid), 사라질 때는 흐려지지 않고 작아진다. 다 끝나면 null
export function numberPose(time, drift) {
  const { life, punch, arc, shrink } = number;
  if (time >= life) return null;
  return {
    x: drift * time,
    y: arc.vy * time - (arc.gravity * time * time) / 2,
    scale: punchScale(time, punch) * Math.min(1, (life - time) / shrink),
  };
}

function punchScale(time, { from, peak, rise, settle }) {
  if (time < rise) return from + (peak - from) * (time / rise);
  const left = Math.max(0, 1 - (time - rise) / (settle - rise));
  return 1 + (peak - 1) * left * left;
}

// 타격과 피격 때 카메라를 흔들고(x, y: m) 잠깐 당긴다(zoom: 거리 비율). 로직 좌표에는 영향이 없다.
export class CameraImpact {
  #shake = { strength: 0, time: Infinity };
  #zoom = { strength: 0, time: Infinity };

  // 약한 타격이 남아 있는 강한 흔들림을 덮지 않는다.
  add({ shake, zoom }) {
    if (shake >= this.#strengthOf(this.#shake, camera.shakeSeconds)) this.#shake = { strength: shake, time: 0 };
    if (zoom >= this.#strengthOf(this.#zoom, camera.zoomSeconds)) this.#zoom = { strength: zoom, time: 0 };
  }

  clear() {
    this.#shake.time = this.#zoom.time = Infinity;
  }

  #strengthOf({ strength, time }, seconds) {
    const left = Math.max(0, 1 - time / seconds);
    return strength * left * left;
  }

  update(dt) {
    this.#shake.time += dt;
    this.#zoom.time += dt;
    const shake = this.#strengthOf(this.#shake, camera.shakeSeconds);
    const zoom = this.#strengthOf(this.#zoom, camera.zoomSeconds);
    if (shake === 0) return { x: 0, y: 0, zoom };
    const angle = this.#shake.time * camera.shakeHz * Math.PI * 2;
    return { x: shake * Math.cos(angle), y: shake * 0.6 * Math.sin(angle * 1.3), zoom };
  }
}
