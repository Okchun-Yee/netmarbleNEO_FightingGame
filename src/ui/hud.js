import balance from '../data/balance.json' with { type: 'json' };
import { h } from './dom.js';

const LABEL_FRAMES = 60;
const START_FRAMES = 40; // '시작!'을 보여 주는 시간
const HURRY_SECONDS = 10; // 타이머를 붉게 바꾸는 남은 시간

// 체력 바, 특수 게이지, 판 승수, 타이머, 콤보 이름, 화면 가운데 안내
export class Hud {
  constructor() {
    this.sides = [0, 1].map(() => {
      const name = h('span');
      const wins = Array.from({ length: balance.gamesToWin }, () => h('em'));
      const health = h('i');
      const gauge = h('i');
      const gaugeBar = h('div.gauge', gauge);
      const move = h('b');
      const root = h('div.side', h('div.name', name, h('div.wins', wins)), h('div.health', health), gaugeBar, move);
      return { root, name, wins, health, gaugeBar, gauge, move, shown: null, frames: 0 };
    });
    this.timer = h('div.timer');
    this.root = h('div', this.sides[0].root, this.timer, this.sides[1].root);
    this.root.id = 'hud';
    this.message = h('div');
    this.message.id = 'message';
    document.body.append(this.root, this.message);
  }

  set visible(visible) {
    this.root.hidden = !visible;
    this.message.hidden = !visible;
  }

  start({ battle }) {
    battle.fighters.forEach(({ data }, i) => {
      this.sides[i].name.textContent = data.name;
      this.sides[i].frames = 0;
    });
  }

  // 로직 한 프레임마다 호출한다. 콤보 기술이 나가면 이름을 잠시 보여 준다.
  observe({ battle }) {
    const sideOf = (fighter) => this.sides[battle.fighters.indexOf(fighter)];
    for (const { type, fighter, defender } of battle.events) {
      if (type === 'rage') this.#showLabel(sideOf(fighter), fighter.data.rage.label);
      if (type === 'break') this.#showLabel(sideOf(defender), '막기 깨짐');
    }
    battle.fighters.forEach((fighter, i) => {
      const side = this.sides[i];
      const label = fighter.move?.label;
      if (label && fighter.actionId !== side.shown) {
        side.shown = fighter.actionId;
        this.#showLabel(side, label);
      }
      if (side.frames > 0) side.frames--;
    });
  }

  #showLabel(side, text) {
    side.frames = LABEL_FRAMES;
    side.move.textContent = text;
  }

  update(round) {
    round.battle.fighters.forEach((fighter, i) => {
      const { health, gauge, gaugeBar, move, wins, frames } = this.sides[i];
      health.style.width = `${(fighter.health / fighter.maxHealth) * 100}%`;
      gauge.style.width = `${(fighter.gauge / balance.gaugeMax) * 100}%`;
      gaugeBar.classList.toggle('full', fighter.gaugeFull);
      move.style.opacity = frames > 0 ? 1 : 0;
      wins.forEach((win, n) => {
        win.hidden = n >= round.gamesToWin;
        win.classList.toggle('won', n < round.wins[i]);
      });
    });
    this.timer.textContent = round.secondsLeft ?? ''; // 튜토리얼에는 시간제한이 없다.
    this.timer.classList.toggle('hurry', round.secondsLeft <= HURRY_SECONDS);
    this.message.textContent = messageOf(round);
  }
}

// 화면 가운데에 크게 띄우는 글자
function messageOf({ phase, phaseFrame, game, result, message }) {
  if (phase === 'drill') return message;
  if (phase === 'intro') return phaseFrame < balance.introFrames * 0.7 ? `${game}판` : '준비';
  if (phase === 'fight') return phaseFrame < START_FRAMES ? '시작!' : '';
  if (phase === 'talk') return '';
  if (phaseFrame < balance.poseFrame) return result.reason === 'ko' ? 'K.O.' : '시간 종료';
  return { 0: '승리', 1: '패배' }[result.winner] ?? '무승부';
}
