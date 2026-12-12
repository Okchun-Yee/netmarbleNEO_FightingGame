// 기술 실행기. 프레임 데이터는 fighters.json의 moves에 있다.

export function startMove(fighter, id) {
  fighter.enter('attack');
  fighter.move = fighter.data.moves[id];
  fighter.moveConnected = false;
  fighter.vx = 0;
}

export const moveLength = ({ startup, active, recovery }) => startup + active + recovery;

// 지금 공격 판정이 있으면 월드 좌표 박스를, 없으면 null을 준다. 한 기술은 한 번만 맞는다.
export function activeHitbox(fighter) {
  if (fighter.movePhase !== 'active' || fighter.moveConnected) return null;
  return fighter.worldBox(fighter.move.hitbox);
}
