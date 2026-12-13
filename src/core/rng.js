// 시드를 고정하면 같은 순서의 난수가 나온다 (AI 재현과 테스트용). mulberry32 알고리즘.
export class Rng {
  constructor(seed = Date.now()) {
    this.state = seed >>> 0;
  }

  // 0 이상 1 미만
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // min 이상 max 이하 정수
  int(min, max) {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  pick(list) {
    return list[this.int(0, list.length - 1)];
  }

  // { 이름: 가중치 }에서 하나를 고른다.
  weighted(weights) {
    const entries = Object.entries(weights);
    let roll = this.next() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [name, weight] of entries) {
      roll -= weight;
      if (roll < 0) return name;
    }
    return entries.at(-1)[0];
  }
}
