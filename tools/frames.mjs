// node tools/frames.mjs  기본 공격의 프레임 표와 약·강공격 관계를 출력한다. 수치는 src/data/fighters.json에서 고친다.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const FPS = 60;

// 공격이 닿은 순간부터 공격한 쪽이 움직일 때까지 남은 프레임
const remaining = (move) => move.active + move.recovery;

// 투사체 기술은 경직 수치가 투사체 쪽에 있다.
const stunSource = (fighter, move) =>
  move.spawns ? fighter.projectiles[move.spawns[0].id] : move;

// 이득이 음수면 공격한 쪽이 그만큼 늦게 움직인다. 투사체는 바로 앞에서 맞힌 기준이다.
export function frameRow(fighter, id) {
  const move = fighter.moves[id];
  const { hitstun, blockstun, damage } = stunSource(fighter, move);
  return {
    startup: move.startup,
    active: move.active,
    recovery: move.recovery,
    total: move.startup + remaining(move),
    onHit: hitstun - remaining(move),
    onBlock: blockstun - remaining(move),
    damage,
  };
}

// 강공격을 쓴 fighter와 약공격으로 받아치는 opponent의 관계
//   interrupt  강공격보다 이만큼 늦게 눌러도 약공격이 먼저 닿는다
//   punish     강공격을 막은 뒤 약공격이 이만큼 여유 있게 확정으로 들어간다
export function heavyRisk(fighter, opponent) {
  const heavy = frameRow(fighter, 'heavy');
  const { startup } = opponent.moves.light;
  return { interrupt: heavy.startup - startup, punish: -heavy.onBlock - startup };
}

async function main() {
  const path = new URL('../src/data/fighters.json', import.meta.url);
  const fighters = Object.values(JSON.parse(await readFile(path, 'utf8')));
  const players = fighters.filter((f) => f.combos.length > 0);
  const opponents = fighters.filter((f) => f.combos.length === 0);

  const rows = {};
  for (const fighter of fighters) {
    for (const [id, name] of [['light', '약'], ['heavy', '강']]) {
      const { startup, active, recovery, total, onHit, onBlock, damage } = frameRow(fighter, id);
      rows[`${fighter.name} ${name}`] = {
        발동: startup, 판정: active, 경직: recovery, 전체: total,
        초: (total / FPS).toFixed(2), '맞으면': onHit, '막히면': onBlock, 데미지: damage,
      };
    }
  }
  console.table(rows);

  const risks = {};
  for (const [a, b] of players.flatMap((p) => opponents.flatMap((o) => [[p, o], [o, p]]))) {
    const { interrupt, punish } = heavyRisk(a, b);
    risks[`${a.name} 강 ← ${b.name} 약`] = { '끊기는 구간': interrupt, '막힌 뒤 반격 여유': punish };
  }
  console.log('강공격 리스크 (프레임, 클수록 위험하고 0 이하면 리스크가 없음)');
  console.table(risks);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
