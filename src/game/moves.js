// 기술 실행기. 프레임 데이터는 fighters.json의 moves에 있다.

export function startMove(fighter, id, { chained = false } = {}) {
  const data = fighter.data.moves[id];
  const move = chained && data.chainStartup ? chainedMove(data) : data;
  fighter.enter('attack');
  fighter.move = move;
  fighter.moveId = id;
  // 이어 치는 공격은 앞선 타격에 밀려난 만큼 따라붙는다.
  fighter.vx = fighter.facing * ((chained && move.chainLunge) || move.lunge || 0);
}

// 콤보로 이어 칠 때는 발동이 chainStartup으로 짧아진다. 그래서 강공격을 처음부터 쓰는 것은 느려서
// 위험하지만, 약공격을 맞힌 뒤에 잇는 강공격은 콤보가 된다.
function chainedMove(move) {
  const skipped = move.startup - move.chainStartup;
  const shift = (list) => list?.map((item) => ({ ...item, frame: Math.max(0, item.frame - skipped) }));
  return { ...move, startup: move.chainStartup, spawns: shift(move.spawns), fx: shift(move.fx) };
}

// 점프 공격을 시작한다. 발동이 끝나면 updateAirMove가 떨어뜨린다.
export function startAirMove(fighter, id) {
  const { vx } = fighter;
  startMove(fighter, id);
  fighter.vx = fighter.move.hover ? 0 : vx;
  if (fighter.move.hover) fighter.vy = 0;
}

// 착지 경직까지 모두 끝났으면 true
export function updateAirMove(fighter) {
  const { move, stateFrame } = fighter;
  if (fighter.grounded) {
    fighter.landedAt ??= stateFrame;
    return stateFrame - fighter.landedAt >= move.recovery;
  }
  if (stateFrame === move.startup) fighter.vy = Math.min(fighter.vy, -move.fallSpeed);
  return false;
}

// 돌진 기술은 dash 구간 동안 같은 속도로 달려간다. 구간은 여러 개일 수 있고, 속도가 음수면 물러난다.
//   past  상대를 맞히거나 이 거리(m)만큼 지나치면 멈춘다
export function updateDash(fighter, opponent) {
  const { stateFrame, facing, move } = fighter;
  const dash = [move.dash ?? []].flat().find(({ from, to }) => stateFrame >= from && stateFrame < to);
  if (!dash) return;
  const passed = (fighter.x - opponent.x) * facing;
  const stopped = dash.past !== undefined && (fighter.moveConnected || passed >= dash.past);
  fighter.vx = stopped ? 0 : facing * dash.speed;
}

export const moveLength = ({ startup, active, recovery }) => startup + active + recovery;

// 여러 번 때리는 기술은 hits에 타격마다 다른 값만 적고, 나머지는 기술의 값을 쓴다.
// 투사체만 쏘는 기술은 hitbox가 없다.
function hitsOf(move) {
  if (move.hits) return move.hits.map((hit) => ({ ...move, ...hit }));
  return move.hitbox ? [{ ...move, frame: move.startup }] : [];
}

// 근접 판정이 나오는 프레임들
export const hitFrames = (move) => hitsOf(move).map(({ frame }) => frame);

// 지금 나와 있는 타격 { hit, index, box }. 이미 맞힌 타격은 connected가 true다.
export function currentHit(fighter) {
  if (fighter.movePhase !== 'active') return null;
  const frame = fighter.stateFrame;
  const hits = hitsOf(fighter.move);
  const index = hits.findIndex((hit) => frame >= hit.frame && frame < hit.frame + hit.active);
  if (index < 0) return null;
  const hit = hits[index];
  return {
    hit,
    index,
    box: fighter.worldBox(hit.hitbox),
    connected: index <= fighter.connectedHit,
  };
}

// 기술의 세기: light, heavy, special. 콤보는 마지막에 누른 버튼을 따르고, 입력과 다르면 데이터의 kind로 적는다.
export function moveKind({ moves, combos }, id) {
  if (id === 'special' || moves[id].kind) return moves[id].kind ?? id;
  const last = combos.find(({ move }) => move === id)?.input.at(-1) ?? id;
  return /(L|light)$/.test(last) ? 'light' : 'heavy';
}

// 판정이 앞으로 닿는 거리 (m)
export function moveReach(move) {
  return Math.max(0, ...hitsOf(move).map(({ hitbox }) => hitbox.x + hitbox.w / 2));
}
