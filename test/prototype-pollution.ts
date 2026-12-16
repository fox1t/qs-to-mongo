import { deepEqual, equal } from 'node:assert/strict'
import { test } from 'node:test'

import qs2m from '../src'

const inheritedNames = Object.getOwnPropertyNames(Object.prototype).filter(
  name => name !== '__proto__',
)
const sharedObjects = [Object.prototype, ...inheritedNames.map(name => Reflect.get({}, name))]
const sharedKeys = sharedObjects.map(shared => Reflect.ownKeys(shared))

// Newer Node versions ignore a changed prototype in `deepEqual`, so this checks every level.
const equalPrototypes = (value: unknown) => {
  if (typeof value === 'object' && value !== null) {
    equal(Object.getPrototypeOf(value), Object.prototype)
    Object.values(value).forEach(equalPrototypes)
  }
}

// Returns the criteria, and fails if the parser changed a prototype in them or added a key to an object
// that the whole process shares.
// Deletes each added key first, so that one failure does not break the other tests.
const parseCriteria = (query: string | object) => {
  const { criteria } = qs2m(query)
  const addedKeys = sharedObjects.flatMap((shared, index) =>
    Reflect.ownKeys(shared).filter(
      key => !sharedKeys[index].includes(key) && Reflect.deleteProperty(shared, key),
    ),
  )
  deepEqual(addedKeys, [])
  equalPrototypes(criteria)
  return criteria
}

test('prototype pollution', async t => {
  await t.test('should drop a __proto__ field from a query string', async t1 => {
    for (const field of [
      '__proto__',
      '!__proto__',
      '__proto__=abc',
      '__proto__!=abc',
      '__proto__>1',
      '__proto__>=1',
      '__proto__<1',
      '__proto__<=1',
      '__proto__:in=1,2',
      '__proto__:or=1,2',
      '__proto__%3D%3E1',
    ]) {
      await t1.test(field, () => {
        deepEqual(parseCriteria(`${field}&field=value`), { field: 'value' })
      })
    }
  })
  await t.test('should drop a __proto__ field from a parsed query', async t1 => {
    for (const query of [
      '{"__proto__":"abc","field":"value"}',
      '{"__proto__":["a","b"],"field":"value"}',
      '{"__proto__":{"polluted":"yes"},"field":"value"}',
      '{"__proto__>1":"","field":"value"}',
    ]) {
      await t1.test(query, () => {
        deepEqual(parseCriteria(JSON.parse(query)), { field: 'value' })
      })
    }
  })
  await t.test('should drop a nested __proto__ field', () => {
    deepEqual(parseCriteria('a[__proto__>]=1&a[b][__proto__>]=1&a[b][c]=d'), {
      a: { b: { c: 'd' } },
    })
    deepEqual(parseCriteria(JSON.parse('{"a":{"b":{"__proto__":{"polluted":"yes"},"c":"d"}}}')), {
      a: { b: { c: 'd' } },
    })
  })
  await t.test('should keep a field whose name only contains __proto__', () => {
    deepEqual(parseCriteria('__proto__x=1&my__proto__=2&__proto__.a=3'), {
      __proto__x: 1,
      my__proto__: 2,
      '__proto__.a': 3,
    })
  })
  await t.test('should keep the prototype of the $or criteria', () => {
    deepEqual(parseCriteria('a:or=1&__proto__:or=/regex/'), { $or: { a: 1 } })
  })
  await t.test(
    'should create criteria for a field with the name of an inherited property',
    async t1 => {
      for (const name of inheritedNames) {
        await t1.test(name, () => {
          deepEqual(parseCriteria({ [name]: 'abc' }), { [name]: 'abc' })
          deepEqual(parseCriteria(`${name}>1&${name}<5`), { [name]: { $gt: 1, $lt: 5 } })
          deepEqual(parseCriteria({ a: { [name]: { b: 'c' } } }), { a: { [name]: { b: 'c' } } })
        })
      }
    },
  )
  await t.test('should replace a falsy value with a later operator on the same field', () => {
    deepEqual(parseCriteria('a=0&a>1'), { a: { $gt: 1 } })
    deepEqual(parseCriteria('a=null&a>1'), { a: { $gt: 1 } })
  })
})
