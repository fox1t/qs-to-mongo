// Characters that end a field name and start an operator in a query parameter.
const operatorDelimiters = '><!=:'

// Matches the field name at the start of a query key, with an optional leading `!`.
const fieldNamePattern = new RegExp(`^!?([^${operatorDelimiters}]+)`)

// Matches a field and an optional operator in a query parameter.
// The field name cannot start with `$`, because MongoDB reads it as an operator.
const fieldQueryPattern = new RegExp(
  `^(!?[^${operatorDelimiters}$][^${operatorDelimiters}]*)(?:=?([><]=?|!?=|:.+=)(.+))?$`,
)

// Returns the field name and the parsed operator parts of a query key and value.
export function parseQueryField(key: string) {
  const match = key.match(fieldNamePattern)
  return {
    fieldName: match ? match[1] : key,
    parts: key.match(fieldQueryPattern),
  }
}
