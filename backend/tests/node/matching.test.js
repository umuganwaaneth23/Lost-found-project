const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateMatchScore, similarTextScore } = require('../../src/matching');
const { itemFieldsValid } = require('../../src/validation');

test('similarity matches reference similar_text percentages for representative inputs', () => {
  assert.equal(similarTextScore('abc', 'abd'), 66.66666666666667);
  assert.equal(similarTextScore(' wallet ', 'Wallet'), 100);
  assert.equal(similarTextScore('café', 'cafe'), 75);
  assert.equal(similarTextScore('', 'abc'), 0);
});

test('match score preserves category, text, date weights and threshold inputs', () => {
  const lost = {
    item_name: 'Wallet',
    category: 'Personal',
    description: 'Brown leather wallet',
    location: 'Kigali',
    item_date: '2026-12-10',
  };
  const found = { ...lost };

  assert.equal(calculateMatchScore(lost, found), 100);
  assert.equal(calculateMatchScore(lost, { ...found, category: 'personal' }), 100);
});

test('item date validation rejects impossible dates and accepts leap days', () => {
  const item = {
    item_name: 'Wallet',
    category: 'Personal',
    description: 'Brown leather wallet',
    location: 'Kigali',
    item_date: '2024-02-29',
  };

  assert.equal(itemFieldsValid(item), null);
  assert.equal(itemFieldsValid({ ...item, item_date: '2025-02-29' }), 'item_date must be a valid calendar date.');
  assert.equal(itemFieldsValid({ ...item, item_date: '2024-2-09' }), 'item_date must use YYYY-MM-DD format.');
  assert.equal(itemFieldsValid({ ...item, item_date: '0099-01-01' }), 'item_date must be a valid calendar date.');
});

test('match dates in the first supported year are handled without JavaScript year offsets', () => {
  const item = {
    item_name: 'Wallet',
    category: 'Personal',
    description: 'Brown leather wallet',
    location: 'Kigali',
    item_date: '1000-01-01',
  };
  assert.equal(calculateMatchScore(item, { ...item }), 100);
});
