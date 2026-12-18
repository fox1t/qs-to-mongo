import { deepEqual, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { inspect } from 'node:util'

import qs2m from '../src'

const forbidden = (name: string) =>
  new Error(`Use of the operator ${name} is forbidden to prevent NoSQL injections.`)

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
      'a:where=sleep(1)',
    ]) {
      await t1.test(query, () => {
        throws(() => qs2m(query), forbidden('$where'))
      })
    }
  })
  await t.test('should throw on a $where field inside $or criteria', async t1 => {
    for (const query of ['$where:or=sleep(1)', '$where:or=sleep(1),sleep(2)']) {
      await t1.test(query, () => {
        throws(() => qs2m(query), forbidden('$where'))
      })
    }
  })
  await t.test('should throw on a nested $where field', async t1 => {
    for (const query of ['a[b][$where]=sleep(1)', 'a[$where][b]=sleep(1)']) {
      await t1.test(query, () => {
        throws(() => qs2m(query), forbidden('$where'))
      })
    }
  })
  await t.test('should throw on any field whose name starts with $', async t1 => {
    for (const [query, name] of [
      ['$expr[$function][body]=sleep(1)', '$expr'],
      ['$function=1', '$function'],
      ['$nor[0][a]=1', '$nor'],
      ['$jsonSchema[type]=object', '$jsonSchema'],
      ['$wherever=3', '$wherever'],
      ['$status=active', '$status'],
      ['!$expr=1', '$expr'],
      ['$expr:or=1,2', '$expr'],
      ['a[$ne]=1', '$ne'],
      ['a[$regex]=abc', '$regex'],
      ['$ne=1', '$ne'],
      ['$regex=abc', '$regex'],
      ['$or[a]=1&$and[b]=2', '$or'],
    ] as [string, string][]) {
      await t1.test(query, () => {
        throws(() => qs2m(query), forbidden(name))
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
    ]) {
      await t1.test(inspect(query), () => {
        throws(() => qs2m(query), forbidden('$where'))
      })
    }
  })
  await t.test('should throw on any field whose name starts with $ in a parsed query', async t1 => {
    for (const [query, name] of [
      [{ $expr: { $function: { body: 'sleep(1)' } } }, '$expr'],
      [{ $nor: [{ a: 1 }] }, '$nor'],
      [{ $jsonSchema: { type: 'object' } }, '$jsonSchema'],
      [{ $wherever: 3 }, '$wherever'],
      [{ a: { $ne: 1 } }, '$ne'],
      [{ a: { $regex: 'abc' } }, '$regex'],
    ] as [object, string][]) {
      await t1.test(inspect(query), () => {
        throws(() => qs2m(query), forbidden(name))
      })
    }
  })
  await t.test('should keep names and values that only contain $where', () => {
    deepEqual(qs2m('a=$where&where=1&a.$where=2&a$b=3').criteria, {
      a: '$where',
      where: 1,
      'a.$where': 2,
      a$b: 3,
    })
  })
  await t.test('should keep colon operators on fields that do not start with $', () => {
    deepEqual(qs2m('field:ne=1&field:regex=/^a/&field:or=1,2').criteria, {
      field: { $ne: 1, $regex: /^a/ },
      $or: [{ field: 1 }, { field: 2 }],
    })
  })
  await t.test('should skip a $where field that is in ignoredFields', () => {
    deepEqual(qs2m('$where=sleep(1)&a=1', { ignoredFields: '$where' }).criteria, { a: 1 })
  })
})
