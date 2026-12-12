import { axis } from './input.js';

const MAX_EVENTS = 32;

// 최근 입력을 프레임 번호와 함께 기록한다.
// 선입력(경직 중에 미리 누른 공격)과 콤보 판정이 이 기록을 읽는다.
export class InputBuffer {
  events = [];

  // direction은 누른 순간의 방향 입력이며 바라보는 방향 기준이다.
  record(command, frame, facing) {
    const forward = axis(command) * facing;
    const direction = forward > 0 ? 'fwd' : forward < 0 ? 'back' : null;
    for (const button of command.pressed) {
      this.events.push({ button, type: 'press', frame, direction, used: false });
    }
    for (const button of command.released) {
      this.events.push({ button, type: 'release', frame, direction, used: false });
    }
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  // 최근 window 프레임 안에 눌렀고 아직 쓰지 않은 버튼 중 가장 나중 것을 꺼낸다.
  // 기록은 콤보 판정을 위해 지우지 않고, 같은 버튼 묶음의 이전 입력까지 사용한 것으로 표시한다.
  takePress(buttons, frame, window) {
    const candidates = this.#unused(buttons);
    const latest = candidates.at(-1);
    if (!latest || frame - latest.frame > window) return null;
    for (const event of candidates) event.used = true;
    return latest;
  }

  // 아직 쓰지 않은 입력 중 가장 먼저 누른 것. 콤보는 누른 순서대로 하나씩 이어 간다.
  firstPress(buttons) {
    return this.#unused(buttons)[0] ?? null;
  }

  #unused(buttons) {
    return this.events.filter((e) => e.type === 'press' && !e.used && buttons.includes(e.button));
  }

  clear() {
    this.events = [];
  }
}
