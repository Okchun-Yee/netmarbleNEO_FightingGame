import { makeCommand } from '../../core/input.js';

const MOVE_FRAMES = 10; // 이동을 정하면 최소 이만큼은 유지해 떨림을 막는다.
const RETREAT_FRAMES = 22;
const GUARD_FRAMES = [26, 44];
const WAIT_FRAMES = [14, 30];

// Behavior Tree가 정한 행동을 키 입력(Command)으로 바꾼다.
// 공격 간격도 여기서 관리한다. 그래서 트리는 같고 수치만 다른 상대를 만들 수 있다.
export class Executor {
  constructor(personality, rng) {
    this.personality = personality;
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.action = 'wait';
    this.frames = 0;
    this.pressed = [];
    this.cooldown = this.#attackInterval();
  }

  get busy() {
    return this.frames > 0;
  }

  get canAttack() {
    return this.cooldown === 0;
  }

  #attackInterval() {
    return this.rng.int(...this.personality.attackInterval);
  }

  #begin(action, frames, pressed = []) {
    this.action = action;
    this.frames = frames;
    this.pressed = pressed;
  }

  approach = () => this.#begin('approach', MOVE_FRAMES);
  retreat = () => this.#begin('retreat', RETREAT_FRAMES);
  wait = () => this.#begin('wait', this.rng.int(...WAIT_FRAMES));
  guard = () => this.#begin('guard', this.rng.int(...GUARD_FRAMES));
  jump = () => this.#begin('jump', 1, ['up']);
  stop = () => this.#begin('none', 0);

  attack(button) {
    this.#begin(button, 1, [button]);
    this.cooldown = this.#attackInterval();
  }

  // 이번 프레임의 Command. 막기는 누르고만 있고 새로 누르지는 않으므로 CPU는 패링하지 않는다.
  command(self, targetX) {
    if (this.cooldown > 0) this.cooldown--;
    if (!this.busy) return makeCommand();
    this.frames--;

    const toward = targetX >= self.x ? 'right' : 'left';
    const away = toward === 'right' ? 'left' : 'right';
    const held = { approach: [toward], jump: [toward], retreat: [away], guard: ['block'] }[this.action];
    const { pressed } = this;
    this.pressed = [];
    return makeCommand({ held, pressed });
  }
}
