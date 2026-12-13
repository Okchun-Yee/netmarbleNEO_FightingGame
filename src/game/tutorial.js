import balance from '../data/balance.json' with { type: 'json' };
import { makeCommand } from '../core/input.js';
import { Battle } from './battle.js';
import { CpuPlayer } from './ai/cpu.js';
import { Round } from './round.js';

const NONE = makeCommand();
const CLEAR_FRAMES = 80; // '성공!'을 보여 주고 다음 단계로 넘어가는 시간
const MARKER_RADIUS = 0.4;
const CALM = new Set(['idle', 'walk', 'block', 'jump']);

// 튜토리얼 6단계 (GDD 8절). 단계마다 성공 조건을 검사하고, 채우면 다음으로 넘어간다.
// 화면에는 Round처럼 보인다(battle, phase, game 등). 마지막 실전만 진짜 Round를 쓴다.
export class Tutorial {
  // data: tutorial.json, player/dummy: fighters.json의 캐릭터
  constructor(data, { player, dummy }, keyboard) {
    this.data = data;
    this.keyboard = keyboard;
    this.battle = new Battle(player, dummy);
    this.finished = false;
    this.phase = 'drill';
    this.wins = [0, 0];
    this.gamesToWin = 0;
    this.#startStep(0);
  }

  #startStep(index) {
    this.index = index;
    this.progress = Object.fromEntries(this.current.goals.map(({ id }) => [id, 0]));
    this.clearFrame = null; // 성공한 뒤 지난 프레임
    this.countedAction = null;
    this.keyboard.reset();
    if (this.current.id === 'spar') {
      const cpu = new CpuPlayer(this.data.sparring);
      this.sparring = new Round(this.battle, [this.keyboard, cpu], 1);
      return;
    }
    const [x1, x2] = this.current.start;
    this.battle.reset();
    this.battle.fighters[0].reset(x1, 1);
    this.battle.fighters[1].reset(x2, -1);
    this.dummy = this.current.id === 'guard' ? new Attacker(this.data.guardDrill) : new Post();
    this.controllers = [this.keyboard, this.dummy];
  }

  get current() {
    return this.data.steps[this.index];
  }

  // 화면에 보여 줄 대전. 실전 단계에서는 진짜 라운드다.
  get round() {
    return this.sparring ?? this;
  }

  // MatchView는 이 값이 바뀌면 남은 이펙트를 지운다.
  get game() {
    return this.index + 1;
  }

  get cleared() {
    return this.clearFrame !== null;
  }

  get message() {
    return this.cleared ? '성공!' : '';
  }

  // 걸어가야 할 곳. 도착했으면 null
  get marker() {
    return this.current.marker !== undefined && !this.progress.reach ? this.current.marker : null;
  }

  // 허수아비의 공격이 닿기까지 남은 프레임. 공격을 준비하지 않으면 null
  get untilHit() {
    return this.sparring ? null : (this.dummy.untilHit ?? null);
  }

  // 콤보마다 지금까지 이어진 입력 수
  comboProgress() {
    const [player] = this.battle.fighters;
    const { inputs, deadline } = player.chain;
    const alive = this.battle.frame <= deadline ? inputs : [];
    return (this.current.combos ?? []).map((move) => {
      const { input } = player.data.combos.find((combo) => combo.move === move);
      if (player.moveId === move) return { input, done: input.length };
      const matching = alive.every(({ button }, i) => BUTTONS[input[i]] === button);
      return { input, done: matching ? alive.length : 0 };
    });
  }

  step() {
    if (this.finished) return;
    if (this.sparring) {
      this.sparring.step();
      if (this.sparring.winner === 0) this.progress.win = 1;
      if (this.sparring.phase === 'done') this.finished = true;
      return;
    }

    const [player, dummy] = this.battle.fighters;
    const jumped = player.state !== 'jump';
    this.battle.step([this.keyboard.command(), this.dummy.command(this.battle)]);
    if (jumped && player.state === 'jump') this.#count('jump');
    if (this.marker !== null && Math.abs(player.x - this.marker) < MARKER_RADIUS) this.#count('reach');
    for (const event of this.battle.events) this.#onEvent(event);
    this.#refill(player, dummy);

    if (this.cleared) {
      if (++this.clearFrame >= CLEAR_FRAMES) this.next();
    } else if (this.current.goals.every(({ id, count }) => this.progress[id] >= count)) {
      this.clearFrame = 0;
    }
  }

  #onEvent({ type, attacker, defender, hit }) {
    const [player] = this.battle.fighters;
    if (defender === player && (type === 'block' || type === 'parry')) {
      this.#count('block'); // 패링도 막은 것으로 친다.
      if (type === 'parry') this.#count('parry');
    }
    if (type !== 'hit' || attacker !== player) return;
    if (this.current.combos?.includes(player.moveId) && hit.knockdown) this.#count('combo');
    if (this.countedAction === player.actionId) return; // 여러 번 때리는 기술도 한 번으로 센다.
    this.countedAction = player.actionId;
    this.#count(attackButton(player));
  }

  #count(id) {
    if (id in this.progress) this.progress[id]++;
  }

  // 연습 중에는 쓰러지지 않게 체력을 채우고, 특수공격 단계에서는 게이지도 채운다.
  #refill(player, dummy) {
    for (const fighter of [player, dummy]) {
      if (CALM.has(fighter.state) || fighter.health < fighter.maxHealth / 3) fighter.health = fighter.maxHealth;
    }
    if (this.current.id === 'special' && player.moveId !== 'special') player.addGauge(balance.gaugeMax);
  }

  // 다음 단계로 넘어간다. 성공하지 않아도 건너뛸 때 쓴다.
  next() {
    if (this.index === this.data.steps.length - 1) this.finished = true;
    else this.#startStep(this.index + 1);
  }
}

const BUTTONS = { L: 'light', H: 'heavy' };

// 지금 기술을 마무리한 버튼 (light, heavy, special)
function attackButton({ moveId, data }) {
  const combo = data.combos.find(({ move }) => move === moveId);
  if (combo) return BUTTONS[combo.input.at(-1).split('+').at(-1)];
  return moveId.replace('jump_', '');
}

// 가만히 서 있는 허수아비
class Post {
  label = '허수아비';

  reset() {}

  command() {
    return NONE;
  }
}

// 일정한 간격으로 다가와 때리는 허수아비. 언제 닿을지 화면에 알려 줄 수 있다.
class Attacker {
  label = '허수아비: 공격';
  untilHit = null;
  #wait;

  constructor({ attack, interval, distance }) {
    this.attack = attack;
    this.interval = interval;
    this.distance = distance;
    this.#wait = interval;
  }

  reset() {}

  command({ fighters: [player, self] }) {
    const { startup } = self.data.moves[this.attack];
    if (self.state === 'attack') {
      this.#wait = this.interval;
      this.untilHit = self.stateFrame < startup && !self.moveConnected ? startup - self.stateFrame : null;
      return NONE;
    }
    const gap = player.x - self.x;
    if (!['idle', 'walk'].includes(self.state) || Math.abs(gap) > this.distance) {
      this.untilHit = null;
      this.#wait = Math.max(this.#wait, this.interval / 2);
      return makeCommand({ held: [gap > 0 ? 'right' : 'left'] });
    }
    this.untilHit = this.#wait + startup;
    if (this.#wait-- > 0) return NONE;
    return makeCommand({ pressed: [this.attack] });
  }
}
