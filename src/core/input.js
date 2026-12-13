// 한글 입력 상태에서도 동작하도록 key가 아니라 code(물리 키)를 쓴다.
const KEYS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  KeyZ: 'light',
  KeyX: 'heavy',
  KeyC: 'block',
  KeyV: 'special',
};

// Command: 로직 한 프레임의 입력. 키보드와 CPU AI가 같은 형태로 만든다.
//   held     지금 누르고 있는 버튼 (Set)
//   pressed  이번 프레임에 누른 버튼 (누른 순서)
//   released 이번 프레임에 뗀 버튼
export function makeCommand({ held = [], pressed = [], released = [] } = {}) {
  return { held: new Set(held), pressed, released };
}

// left/right 입력을 -1, 0, 1로 바꾼다. 둘 다 누르면 0.
export function axis(command) {
  return Number(command.held.has('right')) - Number(command.held.has('left'));
}

export class Keyboard {
  #held = new Set();
  #pressed = [];
  #released = [];

  constructor(target = window) {
    target.addEventListener('keydown', (event) => {
      const button = KEYS[event.code];
      if (!button || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (this.#held.has(button)) return;
      this.#held.add(button);
      this.#pressed.push(button);
    });
    target.addEventListener('keyup', (event) => this.#release(KEYS[event.code]));
    // 창을 벗어나면 keyup이 오지 않으므로 모두 뗀 것으로 처리한다.
    target.addEventListener('blur', () => [...this.#held].forEach((b) => this.#release(b)));
  }

  #release(button) {
    if (this.#held.delete(button)) this.#released.push(button);
  }

  // 판이 새로 시작될 때 아직 처리하지 않은 입력을 버린다.
  reset() {
    this.#pressed = [];
    this.#released = [];
  }

  // 로직 프레임마다 한 번 호출한다. 한 프레임보다 짧게 눌렀다 뗀 입력도 pressed에 남는다.
  command() {
    const command = makeCommand({
      held: this.#held,
      pressed: this.#pressed,
      released: this.#released,
    });
    this.#pressed = [];
    this.#released = [];
    return command;
  }
}
