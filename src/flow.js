import { Battle } from './game/battle.js';
import { Campaign } from './game/campaign.js';
import { CpuPlayer } from './game/ai/cpu.js';
import { Round } from './game/round.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// 타이틀 → 캐릭터 선택 → (상대 소개 → 대전 → 결과) × 4 → 엔딩 또는 게임 오버 → 타이틀
//   demo   타이틀 뒤에서 CPU끼리 싸우는 화면
//   wait   대전 밖의 화면을 보는 중 (로직은 멈춘다)
//   fight  대전 중
//   paused 일시정지
export class Flow {
  // data: { fighters, opponents, players, rounds, stages }, view: { matchView, hud, menu, screens, pauseScreen }
  constructor(data, view, keyboard) {
    Object.assign(this, view);
    this.data = data;
    this.keyboard = keyboard;
    addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.menu.isOpen) this.menu.onKey(event);
      else if (event.code === 'Escape' && !event.repeat) this.pause();
    });
    addEventListener('blur', () => this.pause());
  }

  showTitle(index = 0) {
    if (this.mode !== 'demo') this.#startDemo();
    this.screens.title({
      index,
      start: () => this.#select(),
      moves: () => this.screens.moves({ back: () => this.showTitle(1) }),
    });
  }

  #startDemo() {
    const { fighters, opponents, players, rounds } = this.data;
    const { opponent, stage } = pick(rounds);
    const player = new CpuPlayer(opponents.piyo);
    const left = { command: (battle) => player.command(battle, 0), reset: () => player.reset() };
    this.#setRound({
      player: fighters[pick(Object.keys(players))],
      opponent: fighters[opponent],
      stage,
      controllers: [left, new CpuPlayer(opponents[opponent])],
    });
    this.mode = 'demo';
  }

  #select() {
    this.screens.select({
      choose: (id) => this.startCampaign(id),
      back: () => this.showTitle(),
    });
  }

  startCampaign(playerId) {
    this.campaign = new Campaign(this.data.rounds, playerId);
    this.#introduce();
  }

  // 상대를 소개하는 동안 뒤에는 이번 무대가 보인다.
  #introduce() {
    const { current } = this.campaign;
    this.prepare({
      opponent: this.data.fighters[current.opponent],
      stage: current.stage,
      controller: new CpuPlayer(this.data.opponents[current.opponent]),
    });
    this.screens.intro({
      campaign: this.campaign,
      stage: this.data.stages[current.stage],
      start: () => this.fight(),
    });
  }

  prepare({ opponent, stage, controller, tint }) {
    const player = this.data.fighters[this.campaign.playerId];
    this.#setRound({ player, opponent, stage, tint, controllers: [this.keyboard, controller] });
    this.mode = 'wait';
  }

  #setRound({ player, opponent, stage, tint, controllers }) {
    this.round = new Round(new Battle(player, opponent), controllers);
    this.matchView.start(this.round, stage, { tint });
    this.hud.visible = false;
  }

  fight() {
    this.menu.close();
    this.keyboard.reset();
    this.hud.visible = true;
    this.mode = 'fight';
  }

  pause() {
    if (this.mode !== 'fight') return;
    this.mode = 'paused';
    this.pauseScreen.open(this.campaign.playerId, {
      resume: () => this.fight(),
      title: () => this.showTitle(),
    });
  }

  step() {
    if (this.mode !== 'fight' && this.mode !== 'demo') return;
    this.round.step();
    this.matchView.observe();
    if (this.mode === 'fight' && this.round.phase === 'fight') this.campaign.frames++;
    if (this.round.phase !== 'done') return;
    if (this.mode === 'demo') this.#startDemo();
    else this.#finishRound();
  }

  #finishRound() {
    const { campaign, round } = this;
    const { wins } = round;
    const beaten = campaign.current;
    const title = () => this.showTitle();
    this.mode = 'wait';
    this.hud.visible = false;
    campaign.finishRound(round.winner === 0);
    if (campaign.status === 'over') this.screens.gameOver({ campaign, wins, title });
    else if (campaign.status === 'cleared') this.screens.ending({ campaign, title });
    else this.screens.result({ campaign, beaten, wins, next: () => this.#introduce() });
  }

  render(alpha, dt) {
    const moving = this.mode === 'fight' || this.mode === 'demo';
    this.matchView.render(moving ? alpha : 1, this.mode === 'paused' ? 0 : dt);
  }
}
