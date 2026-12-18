import { parseQueryField } from '../convert/query-field'

const forbiddenFieldNames = ['__proto__', 'constructor', 'prototype']
const removed = Symbol('removed')

const isPlainObject = (value: unknown): value is { [key: string]: unknown } => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const sanitizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    const items = value.map(sanitizeValue)
    if (!items.includes(removed)) {
      return items
    }
    const kept = items.filter(item => item !== removed)
    return kept.length ? kept : removed
  }
  if (!isPlainObject(value)) {
    return value
  }
  const sanitized = sanitizeQuery(value)
  // qs omits empty objects from links. Remove the same filter from the first page.
  return Object.keys(sanitized).length === 0 && Object.keys(value).length > 0 ? removed : sanitized
}

export function sanitizeQuery(object: { [key: string]: unknown }) {
  const sanitized: { [key: string]: unknown } = {}
  for (const key of Object.keys(object)) {
    if (forbiddenFieldNames.includes(parseQueryField(key).fieldName)) {
      continue
    }
    const value = sanitizeValue(object[key])
    if (value === removed) {
      continue
    }
    Object.defineProperty(sanitized, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    })
  }
  return sanitized
}
