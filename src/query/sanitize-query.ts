import { parseQueryField } from '../convert/query-field'

const forbiddenFieldNames = ['__proto__', 'constructor', 'prototype']

const isPlainObject = (value: unknown): value is { [key: string]: unknown } => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const sanitizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue)
  }
  if (!isPlainObject(value)) {
    return value
  }
  return sanitizeObject(value)
}

const sanitizeObject = (object: { [key: string]: unknown }) => {
  const sanitized: { [key: string]: unknown } = {}
  for (const key of Object.keys(object)) {
    if (forbiddenFieldNames.includes(parseQueryField(key).fieldName)) {
      continue
    }
    Object.defineProperty(sanitized, key, {
      value: sanitizeValue(object[key]),
      enumerable: true,
      writable: true,
      configurable: true,
    })
  }
  return sanitized
}

// Removes fields that can change an object prototype from a query at every depth.
export function sanitizeQuery<T extends { [key: string]: unknown }>(query: T): T {
  return sanitizeObject(query) as T
}
