// 캐릭터를 고른 뒤 엔딩이나 게임 오버까지의 진행 (GDD 6절). 라운드를 이기면 다음 상대로 간다.
// 지면 게임 오버이고, 진 라운드부터 다시 도전할 수 있다.
export class Campaign {
  // rounds: rounds.json의 { opponent, stage } 목록
  // challenge: 본편을 깨면 열리는 도전 모드인지 (상대 한 명, GDD 6-5)
  constructor(rounds, playerId, { challenge = false } = {}) {
    this.rounds = rounds;
    this.playerId = playerId;
    this.challenge = challenge;
    this.index = 0;
    this.status = 'playing'; // playing, cleared, over
    this.frames = 0; // 대전에 쓴 시간
  }

  get number() {
    return this.index + 1;
  }

  get current() {
    return this.rounds[this.index];
  }

  finishRound(won) {
    if (!won) this.status = 'over';
    else if (this.number === this.rounds.length) this.status = 'cleared';
    else this.index++;
  }

  // 진 라운드를 처음(1판)부터 다시 한다. 대전 시간은 이어서 재고, 기록을 남기는 도전 모드만 새로 잰다.
  retry() {
    this.status = 'playing';
    if (this.challenge) this.frames = 0;
  }
}
