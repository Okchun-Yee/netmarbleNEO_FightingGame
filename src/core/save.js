// 브라우저에 남기는 기록. 저장소를 쓸 수 없는 환경에서는 기록 없이 동작한다.
const KEY = 'project-f';

export function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export function writeSave(changes) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadSave(), ...changes }));
  } catch {
    // 저장하지 못해도 게임은 그대로 진행한다.
  }
}
