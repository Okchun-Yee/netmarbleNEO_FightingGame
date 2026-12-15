// npm run balance -- [challenge] [swordsman|witch] [반복 횟수]   모두 생략하면 두 캐릭터로 본편을 20회씩 잰다.
// challenge를 붙이면 본편 대신 도전 모드(천사씨)를 잰다.
// 사람처럼 늦게 반응하고 실수하는 봇으로 4라운드를 반복해 클리어율과 시간을 잰다.
// 절대적인 값보다 수치를 바꾸기 전후의 비교에 쓰고, 실제 플레이 기록과 함께 본다.
import { pathToFileURL } from 'node:url';
import balance from '../src/data/balance.json' with { type: 'json' };
import challenge from '../src/data/challenge.json' with { type: 'json' };
import fighters from '../src/data/fighters.json' with { type: 'json' };
import opponents from '../src/data/opponents.json' with { type: 'json' };
import rounds from '../src/data/rounds.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Rng } from '../src/core/rng.js';
import { CpuPlayer } from '../src/game/ai/cpu.js';
import { Battle } from '../src/game/battle.js';
import { Round } from '../src/game/round.js';

const FPS = 60;
const SCREEN_SECONDS = 12; // 라운드마다 상대 소개와 결과 화면에서 쓰는 시간
const MAX_ROUND_FRAMES = 15 * 60 * FPS; // 승부가 나지 않아도 여기서 멈춘다.

//   delay    상대의 행동을 이만큼(프레임) 늦게 본다
//   guard    공격을 보고 막을 확률
//   counter  막은 뒤 빈틈에 반격할 확률
//   pause    공격을 쉬는 시간의 범위 (프레임)
//   drop     콤보를 중간에 놓칠 확률
//   heavy    콤보를 강공격으로 시작할 확률
//   special  특수공격을 아끼지 않는 정도 (1이 최대)
//   read     예고 동작을 알아보고 알맞게 대응할 확률 (천사씨의 기술)
//   timing   패링과 점프를 누르는 시점의 오차 (프레임, 앞뒤로)
export const LEVELS = {
  초보: { delay: 26, guard: 0.4, counter: 0.35, pause: [60, 130], drop: 0.45, heavy: 0.35, special: 0.5, read: 0.2, timing: 12 },
  보통: { delay: 20, guard: 0.6, counter: 0.6, pause: [45, 100], drop: 0.25, heavy: 0.25, special: 0.8, read: 0.45, timing: 8 },
  숙련: { delay: 15, guard: 0.8, counter: 0.85, pause: [30, 70], drop: 0.08, heavy: 0.2, special: 1, read: 0.7, timing: 5 },
};

// 캐릭터마다 다른 싸우는 방식
//   gaps      같은 버튼을 세 번 이을 때의 누르는 간격 (프레임)
//   approach  이 거리(m)보다 멀면 다가간다
//   special   이 거리(m) 안에서 특수공격을 쓴다
//   zone      멀리서 견제할 때의 거리(m)와 쓰는 기술의 비율 (없으면 견제하지 않음)
const STYLES = {
  swordsman: { gaps: { light: [12, 14], heavy: [31, 24] }, approach: 1.35, special: 2 },
  witch: {
    gaps: { light: [14, 14], heavy: [32, 24] },
    approach: 3.5,
    special: 4,
    zone: { distance: [2, 5], moves: { lightCombo: 60, heavy: 16, chargeLight: 12, chargeHeavy: 12 } },
  },
};

const FREE = new Set(['idle', 'walk', 'block']);
const ATTACKING = new Set(['attack', 'charge']);
const DOWN = new Set(['down', 'getup', 'ko']);
const THREAT_DISTANCE = 4; // 이 거리(m) 안에서 시작한 공격만 막으려고 한다.
const CHARGE_FRAMES = 50;
const PARRY_NOTICE = 12; // 패링에 성공한 것을 알아보고 반격을 누르기까지의 시간

// 예고를 보고 정해진 방법으로 대응해야 하는 기술 (GDD 6-5). 그 밖의 공격은 모두 막기로 대응한다.
const { glide_strike: glide, judgement_blow: judgement, wing_triple: triple } = fighters.relixx.moves;
const RESPONSES = { glide_strike: 'jumpOver', judgement_blow: 'parry', wing_triple: 'guardAll', special: 'walkAway' };
const WALK_FRAMES = 115; // 빛 기둥 세 개가 다 내려올 때까지

const charge = (button) => [
  { pressed: [button], held: [button] },
  ...Array(CHARGE_FRAMES).fill({ held: [button] }),
];

// 키보드와 CPU처럼 매 프레임 Command를 만든다.
export class HumanBot {
  constructor(playerId, level, seed) {
    this.style = STYLES[playerId];
    this.level = level;
    this.rng = new Rng(seed);
    this.reset();
  }

  reset() {
    this.zoning = this.rng.next() < 0.5; // 이번 판에 거리를 두고 싸울지
    this.history = [];
    this.script = []; // 이어서 누를 입력
    this.nextAttack = 40;
    this.threat = null;
    this.guardUntil = 0;
    this.blocked = false;
    this.plan = null; // 예고를 알아본 기술에 대한 대응 { until, command }
  }

  command(battle) {
    const [me, foe] = battle.fighters;
    const { frame } = battle;
    const seen = this.#look(battle, foe);
    const distance = Math.abs(seen.x - me.x);
    const [toward, away] = seen.x > me.x ? ['right', 'left'] : ['left', 'right'];

    if (!FREE.has(me.state) && !ATTACKING.has(me.state)) {
      this.script = [];
      this.plan = null;
      if (me.state === 'blockstun') this.blocked = true;
      return makeCommand({ held: frame < this.guardUntil ? ['block'] : [] });
    }
    if (this.script.length > 0) return this.#next();

    if (me.chain.inputs[0]?.button === 'parry' && frame < me.chain.deadline) {
      this.plan = null;
      const wait = me.chain.deadline - balance.parryComboFrames + PARRY_NOTICE - frame;
      this.script = [...Array(Math.max(0, wait)).fill({}), { pressed: ['heavy'], held: [toward] }];
      return this.#next();
    }
    if (!this.#readMove(seen, me, foe, frame)) this.#noticeThreat(seen, distance, frame);
    if (this.plan && frame >= this.plan.until) this.plan = null;
    if (this.plan) return this.plan.command(frame);
    if (this.blocked) {
      this.blocked = false;
      if (foe.movePhase === 'recovery' && this.#chance(this.level.counter)) {
        this.guardUntil = 0;
        this.script = [...Array(this.rng.int(2, 8)).fill({}), ...this.#combo('light')];
        this.#rest(frame, 40);
        return makeCommand();
      }
    }
    if (frame < this.guardUntil) return makeCommand({ held: ['block'] });
    if (seen.down) return makeCommand({ held: distance < 1.8 && this.#chance(0.5) ? [away] : [] });
    if (me.gaugeFull && distance < this.style.special && this.#chance(this.level.special / 30)) {
      return makeCommand({ pressed: ['special'] });
    }

    const { zone, approach } = this.style;
    if (zone && this.zoning && distance > zone.distance[0] && distance < zone.distance[1]) {
      if (frame < this.nextAttack) {
        return makeCommand({ held: distance < 3 && this.#chance(0.6) ? [away] : [] });
      }
      this.#rest(frame, 40);
      this.script = this.#zoneAttack(this.rng.weighted(zone.moves));
      return this.#next();
    }
    if (distance > approach) return makeCommand({ held: this.#chance(0.85) ? [toward] : [] });
    if (frame < this.nextAttack) return makeCommand();
    this.#rest(frame, 25);
    this.script = this.#combo(this.#chance(this.level.heavy) ? 'heavy' : 'light');
    return this.#next();
  }

  // 사람은 화면을 보고 반응하므로 delay만큼 지난 상황을 본다.
  #look(battle, foe) {
    this.history.push({
      x: foe.x,
      down: DOWN.has(foe.state),
      attack: foe.movePhase === 'startup' || foe.movePhase === 'active' ? foe.actionId : null,
      moveId: foe.moveId,
      startedAt: battle.frame - foe.stateFrame,
      projectile: battle.projectiles.find((p) => p.owner === foe)?.actionId ?? null,
    });
    if (this.history.length > this.level.delay) this.history.shift();
    return this.history[0];
  }

  // 예고 동작을 알아보면 그 기술에 맞는 대응을 계획한다. 못 알아보면 다른 공격처럼 막는다.
  #readMove({ attack, moveId, startedAt }, me, foe, frame) {
    const response = attack !== null && RESPONSES[moveId];
    if (!response || attack === this.threat || foe.data !== fighters.relixx) return false;
    if (!this.#chance(this.level.read)) return false;
    this.threat = attack;
    const error = this.rng.int(-this.level.timing, this.level.timing);
    const [toward, away] = foe.x > me.x ? ['right', 'left'] : ['left', 'right'];
    if (response === 'guardAll') {
      this.guardUntil = startedAt + triple.startup + triple.active;
    } else if (response === 'jumpOver') {
      const at = Math.max(frame + 1, startedAt + glide.startup - 2 + error);
      this.#plan(at + 2, (now) => (now === at ? { pressed: ['up'], held: [toward] } : {}));
      this.nextAttack = at + 50; // 넘자마자 뒤에서 때린다.
    } else if (response === 'parry') {
      const at = Math.max(frame + 1, startedAt + judgement.startup - 4 + error);
      const until = startedAt + judgement.startup + judgement.active;
      this.#plan(until, (now) => ({ pressed: now === at ? ['block'] : [], held: now >= at ? ['block'] : [] }));
    } else {
      const room = 5 - Math.abs(me.x) * Math.sign(me.x * (away === 'right' ? 1 : -1));
      this.#plan(frame + WALK_FRAMES, () => ({ held: [room > 2.5 ? away : toward] }));
    }
    return true;
  }

  #plan(until, commandAt) {
    this.plan = { until, command: (now) => makeCommand(commandAt(now)) };
  }

  // 같은 공격에는 막을지 한 번만 정한다.
  #noticeThreat({ projectile, attack }, distance, frame) {
    const threat = projectile ?? (distance < THREAT_DISTANCE ? attack : null);
    if (threat === null || threat === this.threat) return;
    this.threat = threat;
    if (this.#chance(this.level.guard)) this.guardUntil = frame + this.rng.int(35, 60);
  }

  #combo(button) {
    const script = [{ pressed: [button] }];
    for (const gap of this.style.gaps[button]) {
      if (this.#chance(this.level.drop)) break;
      script.push(...Array(gap - 1).fill({}), { pressed: [button] });
    }
    return script;
  }

  #zoneAttack(name) {
    if (name === 'lightCombo') return this.#combo('light');
    if (name === 'heavy') return [{ pressed: ['heavy'] }];
    return charge(name === 'chargeLight' ? 'light' : 'heavy');
  }

  #rest(frame, extra) {
    this.nextAttack = frame + this.rng.int(...this.level.pause) + extra;
  }

  #next() {
    return makeCommand(this.script.shift());
  }

  #chance(rate) {
    return this.rng.next() < rate;
  }
}

// 라운드 하나를 끝까지 진행한다.
export function playRound(playerId, opponentId, level, seeds) {
  const bot = new HumanBot(playerId, level, seeds[0]);
  const cpu = new CpuPlayer(opponents[opponentId], seeds[1]);
  const round = new Round(new Battle(fighters[playerId], fighters[opponentId]), [bot, cpu]);
  const result = { won: false, games: 0, gamesWon: 0, timeouts: 0, frames: 0, fightFrames: 0 };
  let last = null;
  while (round.phase !== 'done' && result.frames < MAX_ROUND_FRAMES) {
    round.step();
    result.frames++;
    if (round.phase === 'fight') result.fightFrames++;
    if (round.result && round.result !== last) {
      last = round.result;
      if (last.reason === 'time') result.timeouts++;
    }
  }
  return Object.assign(result, { won: round.winner === 0, games: round.game, gamesWon: round.wins[0] });
}

function measure(playerId, level, repeat, rounds) {
  const percent = (part, whole) => `${Math.round((part / whole) * 100)}%`;
  const rows = {};
  let clear = 1;
  let fightMinutes = 0;
  let totalMinutes = 0;
  rounds.forEach(({ opponent }, index) => {
    const results = Array.from({ length: repeat }, (_, i) =>
      playRound(playerId, opponent, level, [(i + 1) * 7 + index, i + 1]),
    );
    const sum = (key) => results.reduce((total, result) => total + Number(result[key]), 0);
    const games = sum('games');
    clear *= sum('won') / repeat;
    fightMinutes += sum('fightFrames') / repeat / FPS / 60;
    totalMinutes += (sum('frames') / repeat / FPS + SCREEN_SECONDS) / 60;
    rows[fighters[opponent].name] = {
      라운드승률: percent(sum('won'), repeat),
      판승률: percent(sum('gamesWon'), games),
      판평균초: Math.round(sum('fightFrames') / games / FPS),
      평균판수: Number((games / repeat).toFixed(1)),
      시간초과: percent(sum('timeouts'), games),
    };
  });
  return { rows, clear, fightMinutes, totalMinutes };
}

function main() {
  const args = process.argv.slice(2);
  const players = args.filter((arg) => arg in STYLES);
  const count = args.find((arg) => /^[1-9]\d*$/.test(arg));
  const isChallenge = args.includes('challenge');
  const unknown = args.find((arg) => !players.includes(arg) && arg !== count && arg !== 'challenge');
  if (unknown) {
    console.error(`알 수 없는 값입니다: ${unknown} (도전 모드: challenge, 캐릭터: ${Object.keys(STYLES).join(', ')}, 반복 횟수: 1 이상)`);
    process.exitCode = 1;
    return;
  }
  const repeat = Number(count ?? 20);
  const opponentsToMeet = isChallenge ? [challenge] : rounds;

  for (const playerId of players.length ? players : Object.keys(STYLES)) {
    for (const [name, level] of Object.entries(LEVELS)) {
      const { rows, clear, fightMinutes, totalMinutes } = measure(playerId, level, repeat, opponentsToMeet);
      console.log(
        `\n${fighters[playerId].name} · ${name}: 한 번에 클리어 ${Math.round(clear * 100)}%, ` +
          `대전 시간 ${fightMinutes.toFixed(1)}분, 화면 이동 포함 ${totalMinutes.toFixed(1)}분 (${repeat}회)`,
      );
      console.table(rows);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
