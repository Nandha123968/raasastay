import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrollLockController } from './scrollLock';

test('scrollLock acquires once, reference-counts nested modals, and restores original styles cleanly', () => {
  const controller = createScrollLockController();
  let overflow = '';
  let paddingRight = '';

  const read = () => ({ overflow, paddingRight });
  const apply = (nextOverflow: string, nextPadding: string) => {
    overflow = nextOverflow;
    paddingRight = nextPadding;
  };

  // First modal opens with 15px scrollbar delta
  assert.equal(controller.acquire(() => 15, apply, read), 1);
  assert.equal(overflow, 'hidden');
  assert.equal(paddingRight, '15px');

  // Nested second modal opens — must not double-pad or overwrite original styles
  assert.equal(controller.acquire(() => 15, apply, read), 2);
  assert.equal(overflow, 'hidden');
  assert.equal(paddingRight, '15px');

  // Closing second modal keeps body locked
  assert.equal(controller.release(apply), 1);
  assert.equal(overflow, 'hidden');
  assert.equal(paddingRight, '15px');

  // Closing first modal restores original styles cleanly
  assert.equal(controller.release(apply), 0);
  assert.equal(overflow, '');
  assert.equal(paddingRight, '');
});

test('scrollLock skips paddingRight when scrollbar-gutter: stable reports 0 delta', () => {
  const controller = createScrollLockController();
  let overflow = '';
  let paddingRight = '';

  const read = () => ({ overflow, paddingRight });
  const apply = (nextOverflow: string, nextPadding: string) => {
    overflow = nextOverflow;
    paddingRight = nextPadding;
  };

  controller.acquire(() => 0, apply, read);
  assert.equal(overflow, 'hidden');
  assert.equal(paddingRight, '');

  controller.release(apply);
  assert.equal(overflow, '');
  assert.equal(paddingRight, '');
});
