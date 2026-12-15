import balance from '../../data/balance.json' with { type: 'json' };
import { moveReach } from '../moves.js';

const FREE = new Set(['idle', 'walk', 'block']);
const HELPLESS = new Set(['hitstun', 'parried']);
const CORNER_MARGIN = 0.3; // 벽에서 이 거리(m) 안이면 더 물러날 수 없다고 본다.
const THREAT_MARGIN = 0.4; // 이 거리(m)만큼 더 멀어도 맞을 수 있다고 본다.
const SHOT_DISTANCE = 3; // 투사체가 이 거리(m)보다 멀리서 오면 뛰어넘어 파고들 수 있다고 본다.
const JUMP_IN_DISTANCE = 1; // 점프한 상대가 공격하기 전까지 더 다가올 수 있는 거리(m)
// 본 공격을 기억하는 프레임. 맞아서 굳어 있는 동안 본 공격에도 풀린 뒤에 대응하게 한다.
const THREAT_MEMORY = 40;

// AI가 판단에 쓰는 상황을 모은다.
// 상대에 대한 정보는 reactionFrames만큼 지난 것을 주어 사람처럼 늦게 반응하게 한다.
export class ContextBuilder {
  #history = [];
  #threat = { id: null, age: 0 };
  #blocked = null; // 방금 막은 공격의 actionId

  constructor(reactionFrames) {
    this.reactionFrames = reactionFrames;
  }

  reset() {
    this.#history = [];
    this.#threat = { id: null, age: 0 };
    this.#blocked = null;
  }

  build(self, foe, projectiles) {
    this.#history.push(observe(foe, projectiles));
    while (this.#history.length > this.reactionFrames + 1) this.#history.shift();
    const seen = this.#history[0];
    const distance = Math.abs(seen.x - self.x);
    if (self.state === 'blockstun') this.#blocked = foe.actionId;

    return {
      self,
      seen,
      distance,
      free: FREE.has(self.state),
      cornered: Math.sign(self.x - seen.x) * self.x >= balance.stage.halfWidth - CORNER_MARGIN,
      foeDown: seen.down,
      foeOpen: seen.open,
      threat: this.#remember(findThreat(self, seen, distance)),
      longShot: distance >= SHOT_DISTANCE && (seen.projectiles.length > 0 || Boolean(seen.attack?.shot)),
      counter: this.#findCounter(self, foe),
      inRange: (button) =>
        distance <= moveReach(self.data.moves[button]) + foe.data.hurtbox.w / 2,
    };
  }

  // 직접 막은 공격의 빈틈은 손끝으로 아는 것이므로 반응 지연 없이 판단한다.
  // 약공격이 확실히 먼저 닿는 동안에만 그 공격의 id를 준다.
  #findCounter(self, foe) {
    if (this.#blocked === null || !FREE.has(self.state)) return null;
    if (foe.actionId !== this.#blocked || foe.moveRemaining <= self.data.moves.light.startup + 1) {
      this.#blocked = null;
    }
    return this.#blocked;
  }

  #remember(id) {
    if (id !== null) this.#threat = { id, age: 0 };
    else if (++this.#threat.age > THREAT_MEMORY) this.#threat.id = null;
    return this.#threat.id;
  }
}

function observe(foe, projectiles) {
  return {
    x: foe.x,
    down: foe.state === 'down' || foe.state === 'getup' || foe.state === 'ko',
    open: HELPLESS.has(foe.state) || foe.movePhase === 'recovery',
    attack: observeAttack(foe),
    projectiles: projectiles
      .filter((p) => p.owner === foe)
      .map((p) => ({ id: p.actionId, x: p.x, facing: p.facing, fall: Boolean(p.data.fall) })),
  };
}

function observeAttack(foe) {
  const { actionId: id, move, movePhase, state, data } = foe;
  if (movePhase === 'startup' || movePhase === 'active') {
    const shot = Boolean(move.spawns);
    return { id, shot, reach: shot ? Infinity : moveReach(move) };
  }
  // 점프 공격은 보고 나서 막기에는 빠르므로, 뛰어드는 것부터 위협으로 본다.
  const { jump_light: airMove } = data.moves;
  if (state === 'jump' && airMove) {
    return { id, reach: moveReach(airMove) + JUMP_IN_DISTANCE };
  }
  return null;
}

// 나를 맞힐 수 있는 공격. 시전 동작과 거기서 나온 투사체는 id가 같으므로 대응을 한 번만 정한다.
function findThreat(self, seen, distance) {
  const reach = self.data.hurtbox.w / 2 + THREAT_MARGIN;
  if (seen.attack && distance <= seen.attack.reach + reach) return seen.attack.id;
  const incoming = seen.projectiles.find((p) => p.fall || (self.x - p.x) * p.facing > 0);
  return incoming?.id ?? null;
}
