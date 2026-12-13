import balance from '../data/balance.json' with { type: 'json' };
import { currentHit } from './moves.js';

const INVULNERABLE = new Set(['down', 'getup', 'ko']);

export const isInvulnerable = (fighter) =>
  INVULNERABLE.has(fighter.state) || fighter.stateFrame < (fighter.move?.invulnerable ?? 0);

const overlaps = (a, b) =>
  a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;

// 같은 프레임에 서로 때리면 둘 다 맞도록, 판정을 모두 구한 다음 적용한다.
export function resolveHits(fighters, projectiles, frame) {
  const opponentOf = (fighter) => fighters[fighter === fighters[0] ? 1 : 0];
  const strikes = [];
  for (const attacker of fighters) {
    const current = currentHit(attacker);
    if (!current || current.connected) continue;
    const { facing, moveId } = attacker; // 서로 때리면 적용하는 도중에 기술이 끊기므로 지금 적어 둔다.
    strikes.push({ ...current, attacker, defender: opponentOf(attacker), facing, moveId });
  }
  for (const projectile of projectiles) {
    const { box, data, owner, facing, moveId } = projectile;
    if (!box) continue;
    strikes.push({ box, hit: data, attacker: owner, defender: opponentOf(owner), facing, moveId, projectile });
  }
  return strikes
    .filter(({ box, defender }) => {
      const hurtbox = defender.worldBox(defender.data.hurtbox);
      return !isInvulnerable(defender) && overlaps(box, hurtbox);
    })
    .map((strike) => applyHit(strike, frame));
}

// 공격이 정면에서 왔는지. 투사체는 날아온 방향으로, 근접 공격은 서 있는 위치로 판단한다.
function fromFront({ attacker, defender, facing, projectile }) {
  if (projectile) return facing !== defender.facing;
  return (attacker.x - defender.x) * defender.facing >= 0;
}

// 결과: hit(적중), block(막음), parry(패링), break(막기가 깨짐)
function judge(strike, frame) {
  const { defender, hit } = strike;
  const guarding = defender.state === 'block' || defender.state === 'blockstun';
  if (!guarding || !fromFront(strike)) return 'hit';
  if (hit.guardBreak) return 'break';
  const inWindow = frame - defender.parryStart < balance.parryFrames;
  return defender.state === 'block' && inWindow ? 'parry' : 'block';
}

function applyHit(strike, frame) {
  const { attacker, defender, hit, index, moveId, projectile } = strike;
  const type = judge(strike, frame);
  const rate = { hit: 1, block: balance.blockDamageRate, break: balance.guardBreakDamageRate, parry: 0 }[type];
  const damage = Math.round(hit.damage * attacker.damageRate * rate);

  if (projectile) {
    projectile.done = true;
    // 투사체만 쏘는 기술은 그 투사체가 닿아야 맞힌 것이 된다. 근접 공격과 같은 조건으로 콤보가 이어진다.
    if (projectile.actionId === attacker.actionId && !attacker.move?.hitbox) attacker.connectedHit = 0;
  } else attacker.connectedHit = index;

  if (type === 'parry') applyParry(strike, frame);
  else applyDamage(strike, type, damage);

  if (type === 'hit') attacker.addGauge(hit.gauge);
  else attacker.breakChain(); // 막히거나 패링당하면 콤보가 끊긴다.

  return { type, attacker, defender, damage, hit, moveId, projectile, ...contactPoint(strike) };
}

// 패링에 성공하면 바로 움직일 수 있고, 근접 공격을 한 상대는 크게 굳는다.
function applyParry({ attacker, defender, hit, projectile }, frame) {
  defender.addGauge(balance.parryGauge);
  defender.continueChain([{ button: 'parry' }], frame + balance.parryComboFrames);
  if (projectile) return;
  attacker.enter('parried');
  attacker.stunFrames = hit.parriedFrames ?? balance.parriedFrames;
  attacker.vx = 0;
}

function applyDamage(strike, type, damage) {
  const { defender, hit } = strike;
  const blocked = type === 'block';
  const airborne = !defender.grounded;
  defender.health = Math.max(0, defender.health - damage);
  if (defender.armored && defender.health > 0) return;
  defender.breakChain();

  if (defender.health === 0) {
    defender.enter('ko');
  } else if (blocked) {
    defender.enter('blockstun');
    defender.stunFrames = hit.blockstun;
  } else if (type === 'break') {
    defender.enter('hitstun');
    defender.stunFrames = hit.guardBreak;
  } else if (airborne || hit.knockdown) {
    defender.enter('down');
  } else {
    defender.enter('hitstun');
    defender.stunFrames = hit.hitstun;
  }
  if (airborne || (hit.knockdown && type === 'hit')) defender.vy = balance.airHitPopVelocity;
  knockBack(strike, blocked);
}

// 벽에 몰린 상대는 더 밀리지 않으므로 대신 근접 공격한 쪽이 밀려난다.
// 막으면 덜 밀려나므로 빈틈이 큰 공격을 막은 쪽이 반격할 수 있다.
function knockBack({ attacker, defender, hit, facing, projectile }, blocked) {
  const speed = blocked ? (hit.blockKnockback ?? hit.knockback * balance.blockKnockbackRate) : hit.knockback;
  const cornered = defender.x * facing >= balance.stage.halfWidth;
  defender.vx = cornered ? 0 : facing * speed;
  if (cornered && !projectile && attacker.grounded) attacker.vx = -facing * speed;
}

// 이펙트를 띄울 위치: 판정 박스와 피격 박스가 겹친 부분의 가운데
function contactPoint({ box, defender }) {
  const hurt = defender.worldBox(defender.data.hurtbox);
  return {
    x: (Math.max(box.left, hurt.left) + Math.min(box.right, hurt.right)) / 2,
    y: (Math.max(box.bottom, hurt.bottom) + Math.min(box.top, hurt.top)) / 2,
  };
}
