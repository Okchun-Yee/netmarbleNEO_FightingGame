import balance from '../data/balance.json' with { type: 'json' };
import { makeCommand } from '../core/input.js';

const FPS = 60;
const NONE = makeCommand();
const FREE = new Set(['idle', 'walk', 'block']);
const SKIP_KEYS = ['light', 'heavy'];

// 상대 한 명과의 라운드(3판 2선승). 판의 시작, 시간제한, 승패, 다음 판 준비를 맡는다.
//   intro  시작 전 대기 (입력 무시)
//   fight  대전
//   outro  승패가 난 뒤 연출 (더 맞지 않음)
//   talk   다음 판을 앞두고 진 쪽이 한마디 하는 시간 (GDD 6-4). 라운드가 끝나는 판에는 없다
//   done   라운드 끝
// controllers: 양쪽의 입력 { command(battle), reset() }. 키보드와 CPU가 같은 형태다.
export class Round {
  constructor(battle, controllers, gamesToWin = balance.gamesToWin) {
    this.battle = battle;
    this.gamesToWin = gamesToWin;
    this.controllers = controllers;
    this.wins = [0, 0];
    this.game = 0;
    this.#startGame();
  }

  #startGame() {
    this.game++;
    this.battle.reset();
    this.controllers.forEach((controller) => controller.reset());
    this.timeLeft = balance.gameSeconds * FPS;
    this.talk = null; // 대사를 하는 쪽과 상황 { side, situation: 'behind'(0:1) | 'even'(1:1) }
    this.result = null; // { winner: 0 | 1 | null(무승부), reason: 'ko' | 'time' }
    this.#enter('intro');
  }

  #enter(phase) {
    this.phase = phase;
    this.phaseFrame = 0;
  }

  get secondsLeft() {
    return Math.ceil(this.timeLeft / FPS);
  }

  // 라운드 승자. 아직 끝나지 않았으면 null
  get winner() {
    const index = this.wins.indexOf(this.gamesToWin);
    return index < 0 ? null : index;
  }

  step() {
    if (this.phase === 'done') return;
    // 대기 중에 누른 입력이 시작과 동시에 나가지 않도록 읽기만 하고 버린다.
    const commands = this.controllers.map((controller) => controller.command(this.battle));
    this.phaseFrame++;
    if (this.phase === 'fight') {
      // 컷인으로 멈춘 동안에는 battle.frame이 늘지 않으므로 시간도 흐르지 않는다.
      const { frame } = this.battle;
      this.battle.step(commands);
      this.timeLeft -= this.battle.frame - frame;
      this.#judge();
      return;
    }

    this.battle.step([NONE, NONE]);
    if (this.phase === 'intro') {
      if (this.phaseFrame >= balance.introFrames) this.#enter('fight');
      return;
    }
    if (this.phaseFrame >= balance.poseFrame) this.#pose();
    if (this.phase === 'talk') {
      // 판 끝에 누르던 공격 키로 바로 넘어가지 않게 처음 잠깐은 무시한다.
      const skipped = this.phaseFrame > balance.talkGuardFrames && SKIP_KEYS.some((key) => commands[0].pressed.includes(key));
      if (skipped || this.phaseFrame >= balance.talkFrames) this.#startGame();
      return;
    }
    if (this.phaseFrame < balance.outroFrames) return;
    if (this.winner !== null) this.#enter('done');
    else if (this.result.winner === null) this.#startGame(); // 무승부면 진 쪽이 없다.
    else this.#startTalk(1 - this.result.winner);
  }

  #startTalk(side) {
    this.talk = { side, situation: this.wins[side] === 0 ? 'behind' : 'even' };
    this.#enter('talk');
  }

  #judge() {
    const [a, b] = this.battle.fighters;
    const knockedOut = [a, b].map((fighter) => fighter.state === 'ko');
    if (knockedOut.includes(true)) {
      this.#finish(knockedOut[0] && knockedOut[1] ? null : knockedOut.indexOf(false), 'ko');
    } else if (this.timeLeft <= 0) {
      // 최대 체력이 서로 다르므로 남은 비율로 비교한다.
      const [left, right] = [a, b].map((fighter) => fighter.health / fighter.maxHealth);
      this.#finish(left === right ? null : Number(right > left), 'time');
    }
  }

  // 무승부면 아무도 승수를 얻지 않고 한 판을 더 한다.
  #finish(winner, reason) {
    if (winner !== null) this.wins[winner]++;
    this.result = { winner, reason };
    this.battle.finished = true;
    this.#enter('outro');
  }

  // 이긴 쪽은 하던 동작이 끝나는 대로 승리 자세를 잡는다.
  #pose() {
    const fighter = this.battle.fighters[this.result.winner];
    if (fighter && FREE.has(fighter.state)) fighter.enter('win');
  }
}
