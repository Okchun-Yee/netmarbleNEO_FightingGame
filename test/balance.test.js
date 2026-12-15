import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, playRound } from '../tools/balance.mjs';

test('난이도 측정 봇: 시드가 같으면 결과가 같고, 숙련 봇은 두 캐릭터로 첫 라운드를 이긴다', () => {
  for (const player of ['swordsman', 'witch']) {
    const result = playRound(player, 'kona', LEVELS.숙련, [1, 1]);
    assert.deepEqual(playRound(player, 'kona', LEVELS.숙련, [1, 1]), result);
    assert.equal(result.won, true, player);
  }
});
