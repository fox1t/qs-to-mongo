import { deepEqual, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { inspect } from 'node:util'

import qs2m from '../src'

const forbidden = new Error('Use of the operator $where is forbidden to prevent NoSQL injections.')

test('forbidden operators', async t => {
  await t.test('should throw on a $where field in a query string', async t1 => {
    for (const query of [
      '$where=sleep(1)',
      '%24where=sleep(1)',
      '%24where%3Dsleep(1)',
      '$where=sleep(1)%0A',
      '$where[]=sleep(1)',
      '$where=sleep(1)&$where=sleep(2)',
      '$where!=sleep(1)',
      '$where>1',
      '$where:in=1,2',
      '$where',
      '!$where',
      'a=1&$where=sleep(1)',
    ]) {
      await t1.test(query, () => {
        throws(() => qs2m(query), forbidden)
      })
    }
  })
  await t.test('should throw on a $where field inside $or criteria', async t1 => {
    for (const query of ['$where:or=sleep(1)', '$where:or=sleep(1),sleep(2)']) {
      await t1.test(query, () => {
        throws(() => qs2m(query), forbidden)
      })
    }
  })
  await t.test('should throw on a nested $where field', async t1 => {
    for (const query of [
      '$or[$where]=sleep(1)',
      '$or[$where:or]=sleep(1),sleep(2)',
      'a[b][$where]=sleep(1)',
      'a[$where][b]=sleep(1)',
    ]) {
      await t1.test(query, () => {
        throws(() => qs2m(query), forbidden)
      })
    }
  })
  await t.test('should throw on a $where field in a parsed query', async t1 => {
    for (const query of [
      { $where: 'sleep(1)' },
      { $where: ['sleep(1)'] },
      { $where: { a: 'sleep(1)' } },
      { $where: {} },
      { $where: () => true },
      { $or: { $where: 'sleep(1)' } },
      { $or: { $where: { a: 'sleep(1)' } } },
    ]) {
      await t1.test(inspect(query), () => {
        throws(() => qs2m(query), forbidden)
      })
    }
  })
  await t.test('should keep other fields that start with $', () => {
    deepEqual(qs2m('$or[a]=1&$and[b]=2&$wherever=3').criteria, {
      $or: { a: 1 },
      $and: { b: 2 },
      $wherever: 3,
    })
  })
  await t.test('should keep names and values that only contain $where', () => {
    deepEqual(qs2m('a=$where&where=1&a.$where=2').criteria, {
      a: '$where',
      where: 1,
      'a.$where': 2,
    })
  })
  await t.test('should skip a $where field that is in ignoredFields', () => {
    deepEqual(qs2m('$where=sleep(1)&a=1', { ignoredFields: '$where' }).criteria, { a: 1 })
  })
})
