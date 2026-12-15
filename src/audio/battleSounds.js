import { hitFrames, moveKind } from '../game/moves.js';

const SWING_LEAD = 4; // 판정보다 몇 프레임 먼저 휘두르는 소리를 낼지
const HURRY_SECONDS = 10;
const FALLEN = new Set(['down', 'ko']);

// 로직 한 프레임이 끝날 때마다 대전을 보고 이번에 낼 소리를 고른다. 로직에는 아무 영향도 주지 않는다.
export class BattleSounds {
  #before = null;

  // round: Round 또는 Tutorial. 소리 이름 목록을 돌려준다.
  observe(round) {
    const now = snapshot(round);
    const before = this.#before;
    this.#before = now;
    const ids = new Set(); // 같은 프레임에 같은 소리가 겹치면 한 번만 낸다.
    for (const event of round.battle.events) for (const id of eventSounds(event)) ids.add(id);

    // 판이 바뀌면 캐릭터가 순간 이동하므로 앞 프레임과 비교하지 않는다.
    const continued = before?.round === round && before.game === now.game;
    if (continued) {
      round.battle.fighters.forEach((fighter, i) => {
        for (const id of fighterSounds(fighter, before.fighters[i])) ids.add(id);
      });
      if (now.gaugeFull && !before.gaugeFull) ids.add('gauge_full'); // 플레이어 쪽만 알린다.
      for (const id of phaseSounds(now, before)) ids.add(id);
    }
    return [...ids];
  }
}

function snapshot(round) {
  const { battle, game, phase, secondsLeft, cleared = false, result } = round;
  return {
    round,
    game,
    phase,
    secondsLeft,
    cleared,
    reason: result?.reason,
    gaugeFull: battle.fighters[0].gaugeFull,
    fighters: battle.fighters.map(({ grounded, actionId, stateFrame }) => ({ grounded, actionId, stateFrame })),
  };
}

function eventSounds({ type, attacker, moveId, projectile, fighter }) {
  if (type === 'hit') return [`hit_${moveKind(attacker.data, moveId)}`];
  if (type === 'spawn') return [projectile.data.sound].filter(Boolean);
  if (type === 'vanish') return projectile.landed ? [projectile.data.landSound].filter(Boolean) : [];
  if (type === 'special') return ['cutin'];
  if (type === 'rage') return [fighter.data.rage.sound];
  return [type]; // block, break, parry
}

function* fighterSounds(fighter, before) {
  const { state, stateFrame, actionId, grounded, move, moveId, data } = fighter;
  if (grounded && !before.grounded) yield FALLEN.has(state) ? 'fall' : 'land';
  // 컷인으로 멈춘 동안에는 같은 프레임이 이어지므로 다시 내지 않는다.
  if (actionId === before.actionId && stateFrame === before.stateFrame) return;
  if (actionId !== before.actionId && (state === 'jump' || state === 'charge')) yield state;
  if (!move) return;
  if (move.cue?.frame === stateFrame) yield move.cue.sound;
  if (hitFrames(move).some((frame) => Math.max(0, frame - SWING_LEAD) === stateFrame)) {
    yield moveKind(data, moveId) === 'light' ? 'swing_light' : 'swing_heavy';
  }
}

function* phaseSounds(now, before) {
  if (now.cleared && !before.cleared) yield 'goal';
  if (now.phase === 'fight' && now.secondsLeft !== before.secondsLeft && now.secondsLeft <= HURRY_SECONDS && now.secondsLeft > 0) {
    yield 'timer';
  }
  if (now.phase === before.phase) return;
  if (now.phase === 'fight') yield 'start';
  if (now.phase === 'outro') yield now.reason === 'ko' ? 'ko' : 'start'; // 시간이 다 되면 호각으로 끝낸다.
  if (now.phase === 'talk') yield 'talk';
}
