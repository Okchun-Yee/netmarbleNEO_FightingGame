export const STEP = 1 / 60;

// 탭 전환 등으로 오래 멈췄다 돌아왔을 때 밀린 업데이트를 몰아서 하지 않는다.
const MAX_DELTA = 0.1;

// step()은 항상 1/60초 간격으로 호출한다.
// render(alpha, dt)의 alpha(0~1)는 직전 로직 상태와 현재 상태 사이의 보간 비율이다.
export class Loop {
  paused = false;
  #accumulator = 0;

  constructor(step, render) {
    this.step = step;
    this.render = render;
  }

  // 화면 주기와 무관하게 경과 시간(초)만으로 진행한다.
  advance(elapsed) {
    const dt = this.paused ? 0 : Math.min(elapsed, MAX_DELTA);
    this.#accumulator += dt;
    while (this.#accumulator >= STEP) {
      this.step();
      this.#accumulator -= STEP;
    }
    this.render(this.paused ? 1 : this.#accumulator / STEP, dt);
  }

  // 일시정지 상태에서 한 프레임만 진행한다 (디버그용).
  stepOnce() {
    this.step();
    this.render(1, STEP);
  }

  start() {
    let last = performance.now();
    const tick = (now) => {
      this.advance(Math.max(0, now - last) / 1000);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
