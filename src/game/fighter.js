import balance from '../data/balance.json' with { type: 'json' };
import { InputBuffer } from '../core/inputBuffer.js';

// 전투 로직이 다루는 캐릭터. 좌표는 미터, 속도는 m/s, (x, y)는 발 위치다.
export class Fighter {
  buffer = new InputBuffer();

  constructor(data) {
    this.data = data;
    this.reset(0, 1);
  }

  reset(x, facing) {
    this.x = this.prevX = x;
    this.y = this.prevY = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing; // 1: 오른쪽, -1: 왼쪽
    this.health = balance.health;
    this.state = 'idle';
    this.stateFrame = 0;
    this.stunFrames = 0;
    this.move = null;
    this.moveConnected = false;
    this.buffer.clear();
  }

  get grounded() {
    return this.y === 0;
  }

  // 공격 중일 때의 구간: startup(발동) → active(판정) → recovery(경직)
  get movePhase() {
    if (!this.move) return null;
    const { startup, active } = this.move;
    if (this.stateFrame < startup) return 'startup';
    return this.stateFrame < startup + active ? 'active' : 'recovery';
  }

  enter(state) {
    this.state = state;
    this.stateFrame = 0;
    this.move = null;
  }

  // 데이터의 박스({x, y}는 중심, x는 앞쪽이 +)를 월드 좌표로 바꾼다.
  worldBox({ x, y, w, h }) {
    const cx = this.x + x * this.facing;
    const cy = this.y + y;
    return { left: cx - w / 2, right: cx + w / 2, bottom: cy - h / 2, top: cy + h / 2 };
  }
}
