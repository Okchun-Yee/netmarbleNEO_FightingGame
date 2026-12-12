import balance from '../data/balance.json' with { type: 'json' };
import { activeHitbox } from './moves.js';

const INVULNERABLE = new Set(['down', 'getup', 'ko']);

export const isInvulnerable = (fighter) => INVULNERABLE.has(fighter.state);

const overlaps = (a, b) =>
  a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;

// 같은 프레임에 서로 때리면 둘 다 맞도록, 판정을 모두 구한 다음 적용한다.
export function resolveHits([a, b]) {
  const pairs = [[a, b], [b, a]].filter(([attacker, defender]) => {
    const hitbox = activeHitbox(attacker);
    return (
      hitbox &&
      !isInvulnerable(defender) &&
      overlaps(hitbox, defender.worldBox(defender.data.hurtbox))
    );
  });
  return pairs
    .map(([attacker, defender]) => ({ attacker, defender, move: attacker.move }))
    .map(applyHit);
}

function isBlocking(defender, attacker) {
  const attackFromFront = (attacker.x - defender.x) * defender.facing >= 0;
  return attackFromFront && (defender.state === 'block' || defender.state === 'blockstun');
}

function applyHit({ attacker, defender, move }) {
  const blocked = isBlocking(defender, attacker);
  const damage = blocked ? Math.round(move.damage * balance.blockDamageRate) : move.damage;
  const airborne = !defender.grounded;

  attacker.moveConnected = true;
  defender.health = Math.max(0, defender.health - damage);

  if (defender.health === 0) {
    defender.enter('ko');
  } else if (blocked) {
    defender.enter('blockstun');
    defender.stunFrames = move.blockstun;
  } else if (airborne) {
    defender.enter('down');
  } else {
    defender.enter('hitstun');
    defender.stunFrames = move.hitstun;
  }
  if (airborne) defender.vy = balance.airHitPopVelocity;
  knockBack(attacker, defender, move.knockback);

  return { type: blocked ? 'block' : 'hit', attacker, defender, damage };
}

// 벽에 몰린 상대는 더 밀리지 않으므로 대신 공격한 쪽이 밀려난다.
function knockBack(attacker, defender, speed) {
  const direction = attacker.facing;
  const cornered = defender.x * direction >= balance.stage.halfWidth;
  if (cornered) {
    defender.vx = 0;
    attacker.vx = -direction * speed;
  } else {
    defender.vx = direction * speed;
  }
}
