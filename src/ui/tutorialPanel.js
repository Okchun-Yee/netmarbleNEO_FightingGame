import balance from '../data/balance.json' with { type: 'json' };
import { h } from './dom.js';
import { keyOf } from './moveList.js';

const TIMING_FRAMES = 60; // 막대 하나가 나타내는 시간

// 튜토리얼 안내: 지금 단계, 할 일, 누를 키, 달성 횟수
export class TutorialPanel {
  #shown = null;

  constructor() {
    this.root = h('section');
    this.root.id = 'tutorial';
    this.root.hidden = true;
    document.body.append(this.root);
  }

  hide() {
    this.root.hidden = true;
    this.#shown = null;
  }

  update(tutorial) {
    const { current, progress } = tutorial;
    if (this.#shown !== current) this.#build(tutorial);
    this.root.hidden = false;

    this.goals.forEach(({ node, count }, i) => {
      const { id, count: needed } = current.goals[i];
      count.textContent = `${Math.min(progress[id], needed)}/${needed}`;
      node.classList.toggle('done', progress[id] >= needed);
    });
    const combos = tutorial.comboProgress();
    this.combos.forEach((keys, i) => {
      keys.forEach((key, n) => key.classList.toggle('lit', tutorial.cleared ? combos[i].done === keys.length : n < combos[i].done));
    });
    if (this.needle) this.#updateTiming(tutorial.untilHit);
  }

  // 공격이 닿을 때까지 바늘이 오른쪽으로 움직인다. 노란 구간에서 막기를 새로 누르면 패링이다.
  #updateTiming(untilHit) {
    const near = untilHit !== null && untilHit <= TIMING_FRAMES;
    this.needle.hidden = !near;
    if (near) this.needle.style.left = `${(1 - untilHit / TIMING_FRAMES) * 100}%`;
    this.timing.classList.toggle('now', near && untilHit < balance.parryFrames);
  }

  #build(tutorial) {
    const { current, index, data } = tutorial;
    this.#shown = current;
    this.goals = current.goals.map(({ label }) => {
      const count = h('b');
      return { node: h('li', label, count), count };
    });
    this.combos = tutorial.comboProgress().map(({ input }) => input.map((key) => h('kbd', keyOf(key))));
    this.needle = current.id === 'guard' ? h('i') : null;
    this.timing = this.needle && h('div.timing', h('em'), this.needle);
    this.timing?.style.setProperty('--zone', `${(balance.parryFrames / TIMING_FRAMES) * 100}%`);
    this.root.replaceChildren(
      ...[
        h('header', h('span', `튜토리얼 ${index + 1}/${data.steps.length}`), h('h2', current.title)),
        h('p', current.text),
        this.timing,
        h(
          'div.row',
          (current.keys ?? []).map((keys) => h('span.keys', keys.map((key) => h('kbd', key)))),
          this.combos.map((keys) => h('span.keys.combo', keys)),
          h('ul', this.goals.map(({ node }) => node)),
        ),
        h('footer', h('span', h('kbd', 'Enter'), '이 단계 건너뛰기'), h('span', h('kbd', 'Esc'), '멈춤, 튜토리얼 끝내기')),
      ].filter(Boolean),
    );
  }
}
