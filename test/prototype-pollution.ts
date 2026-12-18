import { deepEqual, equal, ok } from 'node:assert/strict'
import { test } from 'node:test'

import qs2m from '../src'

const inheritedNames = Object.getOwnPropertyNames(Object.prototype).filter(
  name => name !== '__proto__',
)
const allowedInheritedNames = inheritedNames.filter(name => name !== 'constructor')
const prototypeFields = ['__proto__', 'constructor', 'prototype']
const sharedObjects = [Object.prototype, ...inheritedNames.map(name => Reflect.get({}, name))]
const sharedKeys = sharedObjects.map(shared => Reflect.ownKeys(shared))

// Newer Node versions ignore a changed prototype in `deepEqual`, so this checks every level.
const assertPlainPrototypes = (value: unknown) => {
  if (typeof value === 'object' && value !== null) {
    equal(Object.getPrototypeOf(value), Object.prototype)
    Object.values(value).forEach(assertPlainPrototypes)
  }
}

// Returns the criteria, and fails if the parser changed a prototype in them or added a key to an object
// that the whole process shares.
// Deletes each added key first, so that one failure does not break the other tests.
const parseUnpollutedCriteria = (
  query: string | object,
  options: { parserOptions?: unknown } = {},
) => {
  const { criteria } = qs2m(query, options)
  const addedKeys = sharedObjects.flatMap((shared, index) =>
    Reflect.ownKeys(shared).filter(
      key => !sharedKeys[index].includes(key) && Reflect.deleteProperty(shared, key),
    ),
  )
  deepEqual(addedKeys, [])
  assertPlainPrototypes(criteria)
  return criteria
}

test('prototype pollution', async t => {
  await t.test('should drop fields that can change a prototype from a query string', async t1 => {
    for (const name of prototypeFields) {
      await t1.test(name, async t2 => {
        for (const field of [
          name,
          `!${name}`,
          `${name}=abc`,
          `${name}!=abc`,
          `${name}>1`,
          `${name}>=1`,
          `${name}<1`,
          `${name}<=1`,
          `${name}:in=1,2`,
          `${name}:or=1,2`,
        ]) {
          await t2.test(field, () => {
            deepEqual(parseUnpollutedCriteria(`${field}&field=value`), { field: 'value' })
          })
        }
      })
    }
    await t1.test('__proto__%3D%3E1', () => {
      deepEqual(parseUnpollutedCriteria('__proto__%3D%3E1&field=value'), { field: 'value' })
    })
  })
  await t.test('should drop fields that a parser keeps for parsed queries', async t1 => {
    for (const name of prototypeFields) {
      await t1.test(name, () => {
        const query = `${name}=abc&field=value`
        deepEqual(parseUnpollutedCriteria(query, { parserOptions: { allowPrototypes: true } }), {
          field: 'value',
        })
      })
    }
  })
  await t.test('should drop fields that can change a prototype from a parsed query', async t1 => {
    for (const name of prototypeFields) {
      await t1.test(name, async t2 => {
        for (const query of [
          `{"${name}":"abc","field":"value"}`,
          `{"${name}":["a","b"],"field":"value"}`,
          `{"${name}":{"polluted":"yes"},"field":"value"}`,
          `{"${name}>1":"","field":"value"}`,
        ]) {
          await t2.test(query, () => {
            deepEqual(parseUnpollutedCriteria(JSON.parse(query)), { field: 'value' })
          })
        }
      })
    }
  })
  await t.test('should drop nested fields that can change a prototype', () => {
    deepEqual(parseUnpollutedCriteria('a[__proto__>]=1&a[b][__proto__>]=1&a[b][c]=d'), {
      a: { b: { c: 'd' } },
    })
    deepEqual(
      parseUnpollutedCriteria('a[constructor>]=1&a[b][prototype]=1&a[b][constructor]=1&a[b][c]=d'),
      { a: { b: { c: 'd' } } },
    )
    deepEqual(
      parseUnpollutedCriteria(
        JSON.parse(
          '{"a":{"b":{"__proto__":{"polluted":"yes"},"constructor":{"polluted":"yes"},"prototype":"yes","c":"d"}}}',
        ),
      ),
      { a: { b: { c: 'd' } } },
    )
    for (const query of ['a[__proto__>]=1', 'a[constructor>]=1', 'a[prototype]=1']) {
      deepEqual(parseUnpollutedCriteria(query), {})
    }
  })
  await t.test('should keep a field whose name only contains a prototype field', () => {
    deepEqual(
      parseUnpollutedCriteria(
        '__proto__x=1&my__proto__=2&__proto__.a=3&constructorx=4&myconstructor=5&prototypex=6',
      ),
      {
        __proto__x: 1,
        my__proto__: 2,
        '__proto__.a': 3,
        constructorx: 4,
        myconstructor: 5,
        prototypex: 6,
      },
    )
  })
  await t.test('should drop prototype fields from links', () => {
    const result = qs2m(
      JSON.parse(
        '{"__proto__":{"polluted":"yes"},"constructor":"abc","prototype":"def","limit":10,"offset":20,"a":{"__proto__":{"polluted":"yes"},"b":"c"}}',
      ),
    )
    deepEqual(result.links('http://localhost', 95), {
      prev: 'http://localhost?limit=10&offset=10&a%5Bb%5D=c',
      first: 'http://localhost?limit=10&offset=0&a%5Bb%5D=c',
      next: 'http://localhost?limit=10&offset=30&a%5Bb%5D=c',
      last: 'http://localhost?limit=10&offset=90&a%5Bb%5D=c',
    })
  })
  await t.test('should keep the same filters when following pagination links', () => {
    const result = qs2m('a[prototype]=1&b[c][prototype]=2&b[d]=3&status=active&offset=20&limit=10')
    const expected = { b: { d: 3 }, status: 'active' }
    deepEqual(result.criteria, expected)
    const links = result.links('http://localhost', 95)
    ok(links)
    for (const link of [links.prev, links.first, links.next, links.last]) {
      deepEqual(qs2m(new URL(link).search.slice(1)).criteria, expected)
    }
  })
  await t.test('should preserve objects that were already empty in a parsed query', () => {
    const query = { a: {}, b: { c: {}, d: { prototype: 'drop' } } }
    deepEqual(parseUnpollutedCriteria(query), { a: {}, b: { c: {} } })
  })
  await t.test('should remove empty branches inside arrays and keep other entries in links', () => {
    const result = qs2m({
      a: [{ prototype: 'drop' }, { prototype: 'drop', name: 'keep' }],
      b: [{ nested: { prototype: 'drop' } }],
      limit: 10,
      offset: 20,
    })
    const links = result.links('http://localhost', 95)
    deepEqual(links, {
      prev: 'http://localhost?a%5B0%5D%5Bname%5D=keep&limit=10&offset=10',
      first: 'http://localhost?a%5B0%5D%5Bname%5D=keep&limit=10&offset=0',
      next: 'http://localhost?a%5B0%5D%5Bname%5D=keep&limit=10&offset=30',
      last: 'http://localhost?a%5B0%5D%5Bname%5D=keep&limit=10&offset=90',
    })
    deepEqual(result.criteria, qs2m({ a: [{ name: 'keep' }] }).criteria)
  })
  await t.test('should keep the prototype of the $or criteria', () => {
    deepEqual(parseUnpollutedCriteria('a:or=1&__proto__:or=/regex/'), { $or: { a: 1 } })
  })
  await t.test(
    'should create criteria for a field with the name of an inherited property',
    async t1 => {
      for (const name of allowedInheritedNames) {
        await t1.test(name, () => {
          deepEqual(parseUnpollutedCriteria({ [name]: 'abc' }), { [name]: 'abc' })
          deepEqual(parseUnpollutedCriteria(`${name}>1&${name}<5`), {
            [name]: { $gt: 1, $lt: 5 },
          })
          deepEqual(parseUnpollutedCriteria({ a: { [name]: { b: 'c' } } }), {
            a: { [name]: { b: 'c' } },
          })
        })
      }
    },
  )
})
