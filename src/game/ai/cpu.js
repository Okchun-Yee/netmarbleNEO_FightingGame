import { makeCommand } from '../../core/input.js';
import { Rng } from '../../core/rng.js';
import { ContextBuilder } from './context.js';
import { Executor } from './executor.js';
import { tree } from './tree.js';

const MIN_REACTION = 6; // 이보다 빠르면 사람이 할 수 없는 반응이 된다.

// 반응과 공격 간격만 빨라진다. 기술의 예고 동작은 그대로여서 여전히 보고 대응할 수 있다.
const scaled = (personality, scale) => ({
  ...personality,
  reactionFrames: Math.max(MIN_REACTION, Math.round(personality.reactionFrames / scale)),
  attackInterval: personality.attackInterval.map((frames) => Math.round(frames / scale)),
});

// CPU 상대. Context → Behavior Tree → Executor 순서로 매 프레임 Command를 만든다.
export class CpuPlayer {
  constructor(personality, seed) {
    this.personality = personality;
    this.rng = new Rng(seed);
    this.contextBuilder = new ContextBuilder(personality.reactionFrames);
    this.executor = new Executor(personality, this.rng);
    this.reset();
  }

  reset() {
    this.memory = { threat: null, counter: null };
    this.contextBuilder.reset();
    this.executor.reset();
  }

  command(battle, index = 1) {
    const self = battle.fighters[index];
    const foe = battle.fighters[1 - index];
    if (battle.freeze > 0 || battle.isOver) return makeCommand();

    const personality = this.#personalityOf(self);
    this.executor.personality = personality;
    this.contextBuilder.reactionFrames = personality.reactionFrames;
    const context = {
      ...this.contextBuilder.build(self, foe, battle.projectiles),
      personality,
      executor: this.executor,
      memory: this.memory,
      rng: this.rng,
    };
    tree(context);
    return this.executor.command(self, context.seen.x);
  }

  // 격노한 보스는 일부 수치가 바뀌고, 난이도 배율이 있는 상대는 배율만큼 빨라진다.
  #personalityOf({ enraged, scale }) {
    const { rage } = this.personality;
    const current = enraged && rage ? { ...this.personality, ...rage } : this.personality;
    return scale === 1 ? current : scaled(current, scale);
  }

  get label() {
    return `CPU ${this.executor.action}`;
  }
}
