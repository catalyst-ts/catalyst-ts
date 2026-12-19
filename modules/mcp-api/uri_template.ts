// A template expression: an optional '+' operator and one variable name
const TEMPLATE_EXPRESSION = /\{([^{}]*)\}/g
const TEMPLATE_VARIABLE = /^(\+?)([A-Za-z0-9_]+)$/
// A literal between two expressions must contain one of these, so that each expression is bounded
const EXPRESSION_SEPARATOR = /[/?#]/

/**
 * Returns the values of the template variables when the uri matches, or undefined.
 */
export type UriTemplateMatcher = (uri: string) => Record<string, string> | undefined

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Compiles a URI template (RFC 6570) into a matcher. Two expressions are supported:
 *
 * - `{name}` (simple expansion) matches one or more characters, but not '/', '?' or '#'.
 * - `{+name}` (reserved expansion) matches one or more of any character, '/' too.
 *
 * To keep matching linear in the uri length, a template has at most one reserved expansion, and a '/', '?' or '#'
 * must be in the literal text between two expressions. Variable names must be unique.
 *
 * @throws when the template is not supported
 */
export function compileUriTemplate(uriTemplate: string): UriTemplateMatcher {
  const variables: Array<{ name: string; reserved: boolean }> = []
  let pattern = '^'
  let last = 0
  for (const expression of uriTemplate.matchAll(TEMPLATE_EXPRESSION)) {
    const parsed = TEMPLATE_VARIABLE.exec(expression[1])
    if (parsed === null) {
      throw new Error(`URI template '${uriTemplate}': '${expression[0]}' is not supported, use {name} or {+name}`)
    }
    const literal = uriTemplate.slice(last, expression.index)
    checkLiteral(uriTemplate, literal)
    if (variables.length > 0 && !EXPRESSION_SEPARATOR.test(literal)) {
      throw new Error(`URI template '${uriTemplate}': put a '/', '?' or '#' between two expressions`)
    }
    const [, operator, name] = parsed
    const reserved = operator === '+'
    if (variables.some((variable) => variable.name === name)) {
      throw new Error(`URI template '${uriTemplate}': duplicate variable '${name}'`)
    }
    if (reserved && variables.some((variable) => variable.reserved)) {
      throw new Error(`URI template '${uriTemplate}': only one reserved expansion ({+name}) is supported`)
    }
    variables.push({ name, reserved })
    pattern += escapeRegExp(literal) + (reserved ? '(.+?)' : '([^/?#]+)')
    last = expression.index + expression[0].length
  }
  const tail = uriTemplate.slice(last)
  checkLiteral(uriTemplate, tail)
  pattern += `${escapeRegExp(tail)}$`
  if (variables.length === 0) {
    throw new Error(`URI template '${uriTemplate}' has no variables: use a resource with a fixed uri`)
  }
  const regExp = new RegExp(pattern)

  return (uri) => {
    const match = regExp.exec(uri)
    if (match === null) {
      return undefined
    }
    const entries: Array<[string, string]> = []
    for (const [i, variable] of variables.entries()) {
      const value = match[i + 1]
      try {
        // Reserved expansion keeps reserved characters encoded, for example '%2F' stays '%2F'
        entries.push([variable.name, variable.reserved ? decodeURI(value) : decodeURIComponent(value)])
      } catch {
        // Malformed percent encoding
        return undefined
      }
    }
    // Object.fromEntries defines own properties, so a variable named '__proto__' is stored as data
    return Object.fromEntries(entries)
  }
}

function checkLiteral(uriTemplate: string, literal: string): void {
  if (literal.includes('{') || literal.includes('}')) {
    throw new Error(`URI template '${uriTemplate}' has an unmatched '{' or '}'`)
  }
}
