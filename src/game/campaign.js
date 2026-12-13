// 캐릭터를 고른 뒤 엔딩이나 게임 오버까지의 진행 (GDD 6절). 라운드를 이기면 다음 상대로 간다.
// 지면 게임 오버이고, 진 라운드부터 다시 도전할 수 있다.
export class Campaign {
  // rounds: rounds.json의 { opponent, stage } 목록
  constructor(rounds, playerId) {
    this.rounds = rounds;
    this.playerId = playerId;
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

  // 진 라운드를 처음(1판)부터 다시 한다. 대전 시간은 이어서 잰다.
  retry() {
    this.status = 'playing';
  }
}
