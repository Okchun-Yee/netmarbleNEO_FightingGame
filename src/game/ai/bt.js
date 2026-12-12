// Behavior Tree 노드. 노드는 (context) => boolean 함수이며 true는 성공(행동을 정함)이다.

// 앞에서부터 하나가 성공할 때까지 시도한다.
export const selector = (...children) => (context) => children.some((child) => child(context));

// 하나라도 실패하면 멈춘다.
export const sequence = (...children) => (context) => children.every((child) => child(context));

export const condition = (test) => (context) => Boolean(test(context));

// 행동을 정하고 항상 성공한다.
export const action = (run) => (context) => {
  run(context);
  return true;
};

// 가중치에 따라 하나를 골라 실행한다. 같은 상황에서도 행동이 기계적으로 반복되지 않게 한다.
// weights(context)는 { 이름: 가중치 }, children은 { 이름: 노드 }
export const weightedRandom = (weights, children) => (context) =>
  children[context.rng.weighted(weights(context))](context);
