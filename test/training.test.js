import test from 'node:test';
import assert from 'node:assert/strict';
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Battle } from '../src/game/battle.js';
import { Training } from '../src/game/training.js';

test('공격 모드의 허수아비가 상대를 KO시키면 공격을 멈추고, 잠시 뒤 초기화를 알린다', () => {
  const battle = new Battle(fighterData.swordsman, fighterData.swordsman);
  const training = new Training();
  while (training.mode !== 'attack') training.nextMode();
  const [player, dummy] = battle.fighters;
  player.reset(0.6, 1);
  player.health = 10;

  const step = () => battle.step([makeCommand(), training.command(battle)]);
  for (let i = 0; i < 200 && player.state !== 'ko'; i++) step();
  assert.equal(player.state, 'ko');

  let frames = 0;
  while (!training.shouldReset(battle)) {
    step();
    frames++;
    assert.ok(frames < 300);
  }
  assert.equal(dummy.state, 'idle');
});
