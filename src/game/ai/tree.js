import { action, condition, selector, sequence, weightedRandom } from './bt.js';

// 모든 상대가 함께 쓰는 트리 (GDD 7-2). 위에 있을수록 먼저 판단한다.
// 상대별 차이는 opponents.json의 수치(personality)로만 만든다.

const act = (name) => action(({ executor }) => executor[name]());
const attack = (button) => action(({ executor }) => executor.attack(button));

const ACTIONS = {
  light: attack('light'),
  heavy: attack('heavy'),
  special: attack('special'),
  guard: act('guard'),
  retreat: act('retreat'),
  jump: act('jump'),
  wait: act('wait'),
  advance: act('advance'),
  ignore: () => false,
};

// 공통 행동이 아닌 이름은 상대마다 다른 고유 기술(personality.skills)이다.
const choose = (situation) =>
  weightedRandom(
    (c) => c.personality[situation],
    (name) => ACTIONS[name] ?? action(({ executor }) => executor.skill(name)),
  );

// 거리가 personality의 구간(farDistance, midDistance) 안인지. 구간이 없는 상대는 항상 false다.
const within = (name) => ({ personality: { [name]: range }, distance }) =>
  Boolean(range) && distance >= range[0] && distance <= range[1];
const isFar = within('farDistance');
const isMid = within('midDistance');
const isNewThreat = condition((c) => c.threat !== null && c.threat !== c.memory.threat);
const isLongShot = condition((c) => c.longShot && Boolean(c.personality.shot));
const isNewCounter = condition((c) => c.counter !== null && c.counter !== c.memory.counter);
const rememberCounter = action((c) => (c.memory.counter = c.counter));
const rememberThreat = action((c) => (c.memory.threat = c.threat));

export const tree = selector(
  // 1. 경직, 피격, 공격 중에는 할 수 있는 일이 없다.
  sequence(condition((c) => !c.free), act('stop')),

  // 막은 공격의 빈틈이 크면 바로 반격한다 (3번 기회 공격의 하나). 한 번 막을 때 한 번만 판단한다.
  sequence(
    isNewCounter,
    rememberCounter,
    choose('counter'),
  ),

  // 2. 위협 대응: 같은 공격에는 한 번만 판단한다.
  // 멀리서 쏜 투사체에는 뛰어넘어 파고들 수 있어 비율(shot)이 따로 있다.
  sequence(isNewThreat, isLongShot, rememberThreat, choose('shot')),
  sequence(isNewThreat, rememberThreat, choose('threat')),

  // 이미 정한 행동이 있으면 끝날 때까지 이어 간다.
  condition((c) => c.executor.busy),

  // 3. 기회 공격: 상대가 굳어 있고 닿는 거리면 공격 간격을 기다리지 않는다.
  sequence(
    condition((c) => c.foeOpen && c.inRange('light')),
    choose('punish'),
  ),

  // 게이지가 차면 필살기를 쓴다 (쓰는 상대만).
  sequence(
    condition((c) => c.personality.useSpecial && c.self.gaugeFull && !c.foeDown),
    attack('special'),
  ),

  // 멀리서 쓰는 고유 기술이 있는 상대는 다가가기 전에 먼저 고른다.
  sequence(
    condition((c) => !c.foeDown && c.executor.canAttack && isFar(c)),
    choose('far'),
  ),
  sequence(
    condition((c) => !c.foeDown && c.executor.canAttack && isMid(c)),
    choose('mid'),
  ),

  // 4. 거리 조절. 쓰러진 상대에게는 붙지 않고 기다린다.
  sequence(
    condition((c) => !c.foeDown && c.distance > c.personality.preferredDistance[1]),
    act('approach'),
  ),
  sequence(
    condition((c) => c.distance < c.personality.preferredDistance[0] && !c.cornered),
    act('retreat'),
  ),

  // 5. 견제
  sequence(
    condition((c) => !c.foeDown && c.executor.canAttack && c.inRange('light')),
    choose('neutral'),
  ),

  // 6. 대기
  act('wait'),
);
