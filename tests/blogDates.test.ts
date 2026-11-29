import test from 'node:test';
import assert from 'node:assert/strict';
import { day, firstPublishDates, laterDay, todayInIndia } from '../src/lib/blogDates';

/**
 * Blog dates (2026-11-27): `date` is the public publish date, `writtenDate`
 * the admin's record of the writing day (null = same as `date`). A draft's
 * first publish makes the publish day public and keeps the writing day.
 */

test("today is India's date, not UTC's", () => {
  // 23:30 UTC on 26 Nov is 05:00 on 27 Nov in India.
  assert.equal(todayInIndia(new Date('2026-11-26T23:30:00Z')), '2026-11-27');
  assert.equal(todayInIndia(new Date('2026-11-27T10:00:00Z')), '2026-11-27');
});

test('a draft written on 23-11 and published on 27-11 shows 27-11 and keeps 23-11 as written', () => {
  assert.deepEqual(firstPublishDates({ date: '2026-11-23', writtenDate: null, updated: '2026-11-23' }, '2026-11-27'), {
    date: '2026-11-27',
    writtenDate: '2026-11-23',
    updated: '2026-11-27',
  });
});

test('a written date already kept, with no publish date chosen, is kept and the publish day is today', () => {
  assert.deepEqual(firstPublishDates({ date: '2026-11-23', writtenDate: '2026-11-23' }, '2026-11-27'), {
    date: '2026-11-27',
    writtenDate: '2026-11-23',
    updated: '2026-11-27',
  });
});

test('a publish date chosen in the admin before publishing is kept', () => {
  assert.deepEqual(firstPublishDates({ date: '2026-12-01', writtenDate: '2026-11-23', updated: '2026-11-23' }, '2026-11-27'), {
    date: '2026-12-01',
    writtenDate: '2026-11-23',
    updated: '2026-12-01',
  });
});

test('a later "updated" day is not pulled back', () => {
  assert.equal(firstPublishDates({ date: '2026-11-20', writtenDate: '2026-11-10', updated: '2026-11-25' }, '2026-11-27').updated, '2026-11-25');
});

test('timestamps are read as their day, and an empty draft date falls back to today', () => {
  assert.equal(day('2026-11-23T08:00:00.000Z'), '2026-11-23');
  assert.equal(day(null), '');
  assert.deepEqual(firstPublishDates({ date: '', writtenDate: null }, '2026-11-27'), {
    date: '2026-11-27',
    writtenDate: '2026-11-27',
    updated: '2026-11-27',
  });
  assert.equal(laterDay('', '2026-11-27'), '2026-11-27');
});
