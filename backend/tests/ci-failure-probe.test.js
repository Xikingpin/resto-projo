import { test } from 'node:test';
import assert from 'node:assert/strict';

test('temporary CI failure probe - expected to fail', () => {
  assert.fail('Intentional CI failure probe. Remove this test after verifying the CI failure.');
});
