import { BattleSounds } from './audio/battleSounds.js';
import { loadSave, writeSave } from './core/save.js';
import { Battle } from './game/battle.js';
import { Campaign } from './game/campaign.js';
import { CpuPlayer } from './game/ai/cpu.js';
import { Round } from './game/round.js';
import { Tutorial } from './game/tutorial.js';

const DUMMY_TINT = 0x8a8f9c;
const MENU_MUSIC = 'title';
const JINGLE_MS = 2500; // 승리 효과음이 끝난 뒤에 음악을 튼다.

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// 타이틀 → 튜토리얼(첫 실행) → 캐릭터 선택 → (상대 소개 → 대전 → 결과) × 4 → 엔딩 → 타이틀
// 지면 게임 오버이고, 그 라운드에 다시 도전하거나 타이틀로 간다.
// 엔딩을 보면 도전 모드가 열린다: 타이틀 → 캐릭터 선택 → 천사씨 소개 → 대전 → 클리어 또는 게임 오버
//   demo   타이틀 뒤에서 CPU끼리 싸우는 화면
//   wait   대전 밖의 화면을 보는 중 (로직은 멈춘다)
//   fight  대전 중 (튜토리얼 포함)
//   paused 일시정지
export class Flow {
  #battleSounds = new BattleSounds();
  losses = {}; // 상대별로 연속해서 진 횟수. 많이 질수록 공략을 더 자세히 알려 준다.

  // data: { fighters, opponents, players, rounds, challenge, stages, tutorial }
  // view: { matchView, hud, menu, screens, pauseScreen, tutorialPanel, speech, sound }
  constructor(data, view, keyboard) {
    Object.assign(this, view);
    this.data = data;
    this.keyboard = keyboard;
    addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'KeyM' && !event.repeat) this.sound.toggleMute();
      else if (this.menu.isOpen) this.menu.onKey(event);
      else if (event.repeat) return;
      else if (event.code === 'Escape') this.pause();
      else if (event.code === 'Enter' && this.mode === 'fight') this.tutorial?.next();
    });
    addEventListener('blur', () => this.pause());
  }

  showTitle(index = 0) {
    if (this.mode !== 'demo') this.#startDemo();
    this.sound.music.duck(false);
    this.sound.music.play(MENU_MUSIC);
    const { challengeUnlocked = false, challengeRecords = {} } = loadSave();
    this.screens.title({
      index,
      records: challengeRecords,
      challenge: challengeUnlocked ? () => this.#select({ challenge: true }) : null,
      start: () => (loadSave().tutorial ? this.#select() : this.startTutorial()),
      tutorial: () => this.startTutorial(),
      moves: () => this.screens.moves({ back: () => this.showTitle(3) }),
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

  #select({ challenge = false } = {}) {
    this.screens.select({
      challenge,
      choose: (id) => (challenge ? this.startChallenge(id) : this.startCampaign(id)),
      back: () => this.showTitle(challenge ? 1 : 0),
    });
  }

  // 실제 전투 로직 위에서 단계별로 연습한다. 끝내거나 건너뛰면 다음부터는 자동으로 시작하지 않는다.
  startTutorial() {
    const { fighters, tutorial } = this.data;
    const dummy = { ...fighters[tutorial.player], name: '허수아비', health: tutorial.dummyHealth };
    const steps = new Tutorial(tutorial, { player: fighters[tutorial.player], dummy }, this.keyboard);
    this.sound.music.play(MENU_MUSIC);
    this.#show(steps, tutorial.stage, DUMMY_TINT);
    this.tutorial = steps;
    this.fight();
  }

  #finishTutorial() {
    writeSave({ tutorial: true });
    this.mode = 'wait';
    this.hud.visible = false;
    this.tutorialPanel.hide();
    this.sound.music.duck(false);
    this.sound.play('goal');
    this.screens.tutorialDone({ next: () => this.#select(), title: () => this.showTitle() });
  }

  startCampaign(playerId) {
    this.campaign = new Campaign(this.data.rounds, playerId);
    this.#introduce();
  }

  startChallenge(playerId) {
    this.campaign = new Campaign([this.data.challenge], playerId, { challenge: true });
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
      tip: this.#tip(current),
      stage: this.data.stages[current.stage],
      start: () => this.fight(),
    });
  }

  #tip({ opponent, tips }) {
    return tips[Math.min(this.losses[opponent] ?? 0, tips.length - 1)];
  }

  prepare({ opponent, stage, controller, tint }) {
    const player = this.data.fighters[this.campaign.playerId];
    this.sound.music.play(this.data.stages[stage].music);
    this.#setRound({ player, opponent, stage, tint, controllers: [this.keyboard, controller] });
    this.mode = 'wait';
  }

  #setRound({ player, opponent, stage, tint, controllers }) {
    this.#show(new Round(new Battle(player, opponent), controllers), stage, tint);
  }

  #show(round, stage, tint) {
    this.round = round;
    this.tutorial = null;
    this.matchView.start(round, stage, { tint });
    this.hud.visible = false;
    this.tutorialPanel.hide();
  }

  fight() {
    this.menu.close();
    this.keyboard.reset();
    this.sound.music.duck(false);
    this.hud.visible = true;
    this.mode = 'fight';
  }

  pause() {
    if (this.mode !== 'fight') return;
    this.mode = 'paused';
    this.sound.music.duck(true);
    this.tutorialPanel.hide();
    const resume = () => this.fight();
    const title = () => this.showTitle();
    if (this.tutorial) {
      this.pauseScreen.open(this.data.tutorial.player, { resume, skip: () => this.#finishTutorial(), title });
    } else {
      this.pauseScreen.open(this.campaign.playerId, { resume, title });
    }
  }

  step() {
    if (this.mode !== 'fight' && this.mode !== 'demo') return;
    if (this.tutorial) return this.#stepTutorial();
    this.round.step();
    this.matchView.observe();
    this.#playSounds();
    if (this.mode === 'fight' && this.round.phase === 'fight') this.campaign.frames++;
    if (this.round.phase !== 'done') return;
    if (this.mode === 'demo') this.#startDemo();
    else this.#finishRound();
  }

  // 타이틀 뒤에서 싸우는 CPU들은 소리를 내지 않는다.
  #playSounds() {
    if (this.mode !== 'fight') return;
    for (const id of this.#battleSounds.observe(this.round)) this.sound.play(id);
  }

  // 마지막 실전 단계에서는 화면에 보이는 대전이 진짜 라운드로 바뀐다.
  #stepTutorial() {
    this.tutorial.step();
    this.round = this.matchView.round = this.tutorial.round;
    this.matchView.observe();
    this.#playSounds();
    if (this.tutorial.finished) this.#finishTutorial();
  }

  #finishRound() {
    const { campaign, round } = this;
    const { wins } = round;
    const beaten = campaign.current;
    const title = () => this.showTitle();
    this.mode = 'wait';
    this.hud.visible = false;
    const won = round.winner === 0;
    this.losses[beaten.opponent] = won ? 0 : (this.losses[beaten.opponent] ?? 0) + 1;
    campaign.finishRound(won);
    this.sound.music.play(null);
    this.sound.play(won ? 'win' : 'lose');
    if (campaign.status === 'cleared') this.sound.music.play(MENU_MUSIC, JINGLE_MS);
    const retry = () => {
      campaign.retry();
      this.#introduce();
    };
    if (campaign.status === 'over') this.screens.gameOver({ campaign, wins, tip: this.#tip(beaten), retry, title });
    else if (campaign.challenge) this.#clearChallenge();
    else if (campaign.status === 'cleared') this.screens.ending({ campaign, title: this.#unlockChallenge() ?? title });
    else this.screens.result({ campaign, beaten, wins, next: () => this.#introduce() });
  }

  // 처음 깼으면 도전 모드를 열고, 엔딩 다음에 보여 줄 도전장을 돌려준다.
  #unlockChallenge() {
    if (loadSave().challengeUnlocked) return null;
    writeSave({ challengeUnlocked: true });
    return () => {
      this.sound.play('unlock');
      this.screens.invitation({
        challenge: this.data.challenge,
        accept: () => this.#select({ challenge: true }),
        title: () => this.showTitle(1),
      });
    };
  }

  // 캐릭터별로 가장 빨리 깬 시간(프레임)을 남긴다.
  #clearChallenge() {
    const { playerId, frames } = this.campaign;
    const { challengeRecords = {} } = loadSave();
    const previous = challengeRecords[playerId] ?? Infinity;
    writeSave({ challengeRecords: { ...challengeRecords, [playerId]: Math.min(previous, frames) } });
    this.screens.challengeClear({
      campaign: this.campaign,
      best: Math.min(previous, frames),
      isRecord: frames < previous,
      title: () => this.showTitle(1),
    });
  }

  render(alpha, dt) {
    if (this.tutorial && this.mode === 'fight') this.tutorialPanel.update(this.tutorial);
    this.speech.update(this.mode === 'fight' ? this.round : null);
    const moving = this.mode === 'fight' || this.mode === 'demo';
    this.matchView.render(moving ? alpha : 1, this.mode === 'paused' ? 0 : dt);
  }
}
