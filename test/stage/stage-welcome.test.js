import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STAGE_WELCOME_HOLD,
  STAGE_WELCOME_LINES,
  STAGE_WELCOME_SLIDE,
  advanceStageWelcome,
  welcomeCatX,
  welcomeEntranceProgress,
  welcomeEntranceX,
  welcomeTextX,
} from '../../src/pixel-chase.js';

const restX = 100;
const offX = 800;

test('welcome copy is the two project-week lines', () => {
  assert.deepEqual(STAGE_WELCOME_LINES, [
    '【歡迎來到創作週！】',
    '【Welcome to the Project Week】',
  ]);
  assert.equal(STAGE_WELCOME_HOLD, 5);
});

test('welcome text enters from the right, holds, then leaves to the right', () => {
  assert.equal(welcomeTextX('in', 0, restX, offX), offX);
  assert.equal(welcomeTextX('in', STAGE_WELCOME_SLIDE, restX, offX), restX);
  assert.ok(welcomeTextX('in', STAGE_WELCOME_SLIDE / 2, restX, offX) > restX);
  assert.equal(welcomeTextX('hold', 2.5, restX, offX), restX);
  assert.equal(welcomeTextX('out', 0, restX, offX), restX);
  assert.equal(welcomeTextX('out', STAGE_WELCOME_SLIDE, restX, offX), offX);
  assert.ok(welcomeTextX('out', STAGE_WELCOME_SLIDE / 2, restX, offX) > restX);
});

test('welcome text enters with the mouse and arrives when the mouse does', () => {
  const startX = 860;
  const homeX = 420;
  assert.equal(welcomeEntranceProgress(startX, startX, homeX), 0);
  assert.equal(welcomeEntranceProgress(homeX, startX, homeX), 1);
  assert.equal(welcomeEntranceProgress(homeX - 10, startX, homeX), 1);
  const mid = welcomeEntranceProgress((startX + homeX) / 2, startX, homeX);
  assert.ok(Math.abs(mid - 0.5) < 0.001);
  assert.equal(welcomeEntranceX(0, restX, offX), offX);
  assert.equal(welcomeEntranceX(1, restX, offX), restX);
  assert.equal(welcomeEntranceX(mid, restX, offX), (offX + restX) / 2);
});

test('the running cat comes in from the left and chases the text away', () => {
  const homeX = 40;
  const offLeft = -80;
  assert.equal(welcomeCatX(0, homeX, offLeft), offLeft);
  assert.equal(welcomeCatX(STAGE_WELCOME_SLIDE, homeX, offLeft), homeX);
  const mid = welcomeCatX(STAGE_WELCOME_SLIDE / 2, homeX, offLeft);
  assert.ok(mid > offLeft && mid < homeX);
  assert.ok(welcomeTextX('out', STAGE_WELCOME_SLIDE / 2, restX, offX) > restX);
});

test('the welcome holds for five seconds before the cat enters', () => {
  let state = { phase: 'in', t: 0 };
  state = advanceStageWelcome(state, STAGE_WELCOME_SLIDE);
  assert.deepEqual(state, { phase: 'hold', t: 0 });
  state = advanceStageWelcome(state, STAGE_WELCOME_HOLD - 0.01);
  assert.equal(state.phase, 'hold');
  state = advanceStageWelcome(state, 0.01);
  assert.equal(state.phase, 'out');
  assert.ok(state.t < 0.001);
  state = advanceStageWelcome(state, STAGE_WELCOME_SLIDE);
  assert.equal(state, null);
});
