// 콤보 표(fighters.json의 combos)와 입력 기록을 비교한다.
// 표기: L 약, H 강, back+H 뒤+강, fwd+H 앞+강, parry 패링 성공, hold:L 약 유지

const BUTTONS = { L: 'light', H: 'heavy', parry: 'parry' };

function matches(token, input) {
  const [direction, key] = token.includes('+') ? token.split('+') : [null, token];
  return BUTTONS[key] === input.button && (!direction || direction === input.direction);
}

// inputs: [{ button, direction }] 누른 순서대로.
// 콤보가 완성되면 { combo }, 아직 이어지는 중이면 { combo: null }, 맞는 콤보가 없으면 null.
// 완성이 우선이라 [약, 뒤+강]은 [약, 강, 강]의 중간이 아니라 전용 콤보가 된다.
export function matchCombo(combos, inputs) {
  const candidates = combos.filter(
    ({ input }) =>
      input.length >= inputs.length && inputs.every((item, i) => matches(input[i], item)),
  );
  if (candidates.length === 0) return null;
  return { combo: candidates.find(({ input }) => input.length === inputs.length) ?? null };
}

// 버튼을 누르고 있으면 나가는 콤보
export function holdCombo(combos, button) {
  return combos.find(({ input }) => {
    const [kind, key] = input[0].split(':');
    return kind === 'hold' && BUTTONS[key] === button;
  });
}
