import test from 'node:test';
import assert from 'node:assert/strict';
import fighterData from '../src/data/fighters.json' with { type: 'json' };
import { makeCommand } from '../src/core/input.js';
import { Battle } from '../src/game/battle.js';
import { Training } from '../src/game/training.js';

test('공격 모드의 허수아비가 상대를 KO시키면 공격을 멈춘다', () => {
  const battle = new Battle(fighterData.swordsman, fighterData.swordsman);
  const training = new Training('attack');
  const [player, dummy] = battle.fighters;
  player.reset(0.6, 1);
  player.health = 10;

  const step = () => battle.step([makeCommand(), training.command(battle)]);
  for (let i = 0; i < 200 && !battle.isOver; i++) step();
  assert.equal(player.state, 'ko');
  for (let i = 0; i < 200; i++) step();
  assert.equal(dummy.state, 'idle');
});
