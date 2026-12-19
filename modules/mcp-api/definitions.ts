import type {
  McpAnnotations,
  McpIcon,
  McpJsonSchema,
  McpMeta,
  McpPromptArgument,
  McpToolAnnotations,
} from './protocol.ts'
import { compileUriTemplate, type UriTemplateMatcher } from './uri_template.ts'

const MCP_NAME = /^[A-Za-z0-9_.-]{1,128}$/
// RFC 9110 field-name token characters
const HEADER_TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
// Keywords with JSON data values, not subschemas
const DATA_KEYWORDS = new Set(['const', 'default', 'enum', 'examples'])

/**
 * @returns true when the name is a valid tool or prompt name: 1 to 128 characters of A-Z, a-z, 0-9, '_', '-' or '.'
 */
export function isValidMcpName(name: string): boolean {
  return MCP_NAME.test(name)
}

function checkMcpName(kind: string, name: string): void {
  if (!isValidMcpName(name)) {
    throw new Error(`MCP ${kind} name '${name}' must be 1 to 128 characters of A-Z, a-z, 0-9, '_', '-' or '.'`)
  }
}

/**
 * The description and schemas of a tool, as `tools/list` returns them.
 */
export interface McpToolDefinition {
  readonly title?: string
  readonly description?: string

  /**
   * The JSON Schema (2020-12) of the tool arguments. The root must have `type: 'object'`. The default is
   * `{ type: 'object' }`, for a tool without arguments.
   */
  readonly inputSchema?: McpJsonSchema

  /**
   * The JSON Schema (2020-12) of the structured content of the result.
   */
  readonly outputSchema?: McpJsonSchema

  readonly annotations?: McpToolAnnotations
  readonly icons?: readonly McpIcon[]
  readonly _meta?: McpMeta
}

/**
 * A tool argument that the client copies into an `Mcp-Param-{header}` HTTP header. The input schema declares it with
 * `x-mcp-header`.
 */
export interface McpHeaderParameter {
  readonly header: string
  /** The property names from the root of the arguments to the value. */
  readonly path: readonly string[]
  readonly type: 'string' | 'integer' | 'boolean'
}

/**
 * A validated tool definition.
 */
export interface McpToolMetadata {
  readonly name: string
  readonly definition: McpToolDefinition & { readonly inputSchema: McpJsonSchema }
  readonly headerParameters: readonly McpHeaderParameter[]
}

/**
 * Collects the `x-mcp-header` annotations of an input schema, and checks the rules of the Streamable HTTP transport:
 * the property must be reachable from the root through `properties` keys only, the header must be an HTTP token
 * that is unique (case is ignored), and the property type must be string, integer or boolean.
 *
 * @throws when an annotation breaks a rule
 */
export function collectHeaderParameters(toolName: string, inputSchema: McpJsonSchema): McpHeaderParameter[] {
  const found: McpHeaderParameter[] = []

  // The path is undefined when the node cannot be reached from the root through 'properties' only
  const visit = (node: unknown, path: string[] | undefined): void => {
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item, undefined)
      }
      return
    }
    if (node === null || typeof node !== 'object') {
      return
    }
    const schema = node as Record<string, unknown>
    if (Object.hasOwn(schema, 'x-mcp-header')) {
      const header = schema['x-mcp-header']
      if (path === undefined || path.length === 0) {
        throw new Error(`MCP tool '${toolName}': put x-mcp-header on a property that 'properties' keys reach`)
      }
      if (typeof header !== 'string' || !HEADER_TOKEN.test(header)) {
        throw new Error(`MCP tool '${toolName}': x-mcp-header '${String(header)}' must be an HTTP header token`)
      }
      if (schema.type !== 'string' && schema.type !== 'integer' && schema.type !== 'boolean') {
        throw new Error(`MCP tool '${toolName}': x-mcp-header '${header}' must be on a string, integer or boolean`)
      }
      if (found.some((parameter) => parameter.header.toLowerCase() === header.toLowerCase())) {
        throw new Error(`MCP tool '${toolName}': x-mcp-header '${header}' is not unique`)
      }
      found.push({ header, path, type: schema.type })
    }
    for (const [keyword, value] of Object.entries(schema)) {
      if (DATA_KEYWORDS.has(keyword)) {
        continue
      }
      if (keyword === 'properties' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
        for (const [property, subschema] of Object.entries(value)) {
          visit(subschema, path === undefined ? undefined : [...path, property])
        }
      } else {
        visit(value, undefined)
      }
    }
  }

  visit(inputSchema, [])
  return found
}

/**
 * Validates a tool definition.
 *
 * @throws when the name is not valid, the input schema root is not an object, or an `x-mcp-header` breaks a rule
 */
export function defineMcpTool(name: string, definition: McpToolDefinition = {}): McpToolMetadata {
  checkMcpName('tool', name)
  const inputSchema = definition.inputSchema ?? { type: 'object' }
  if (inputSchema.type !== 'object') {
    throw new Error(`MCP tool '${name}': the inputSchema root must have type 'object'`)
  }
  return {
    name,
    definition: { ...definition, inputSchema },
    headerParameters: collectHeaderParameters(name, inputSchema),
  }
}

/**
 * The description of a resource with a fixed uri, as `resources/list` returns it.
 */
export interface McpResourceDefinition {
  readonly name: string
  readonly title?: string
  readonly description?: string
  readonly mimeType?: string
  /** The size of the raw content in bytes, if known. */
  readonly size?: number
  readonly annotations?: McpAnnotations
  readonly icons?: readonly McpIcon[]
  readonly _meta?: McpMeta
}

export interface McpResourceMetadata {
  readonly uri: string
  readonly definition: McpResourceDefinition
}

/**
 * Validates a resource with a fixed uri.
 *
 * @throws when the uri is empty or is a template
 */
export function defineMcpResource(uri: string, definition: McpResourceDefinition): McpResourceMetadata {
  if (uri.length === 0 || uri.includes('{')) {
    throw new Error(`MCP resource uri '${uri}' must not be empty or a template: use a resource template`)
  }
  return { uri, definition }
}

/**
 * The description of a resource template, as `resources/templates/list` returns it.
 */
export interface McpResourceTemplateDefinition {
  readonly name: string
  readonly title?: string
  readonly description?: string
  /** Only when all resources that match the template have the same type. */
  readonly mimeType?: string
  readonly annotations?: McpAnnotations
  readonly icons?: readonly McpIcon[]
  readonly _meta?: McpMeta
}

export interface McpResourceTemplateMetadata {
  readonly uriTemplate: string
  readonly definition: McpResourceTemplateDefinition
  readonly match: UriTemplateMatcher
}

/**
 * Validates a resource template and compiles its matcher.
 *
 * @throws when the template is not supported, see `compileUriTemplate`
 */
export function defineMcpResourceTemplate(
  uriTemplate: string,
  definition: McpResourceTemplateDefinition,
): McpResourceTemplateMetadata {
  return { uriTemplate, definition, match: compileUriTemplate(uriTemplate) }
}

/**
 * The description of a prompt, as `prompts/list` returns it.
 */
export interface McpPromptDefinition {
  readonly title?: string
  readonly description?: string
  readonly arguments?: readonly McpPromptArgument[]
  readonly icons?: readonly McpIcon[]
  readonly _meta?: McpMeta
}

export interface McpPromptMetadata {
  readonly name: string
  readonly definition: McpPromptDefinition
}

/**
 * Validates a prompt definition.
 *
 * @throws when the name is not valid, or two arguments have the same name
 */
export function defineMcpPrompt(name: string, definition: McpPromptDefinition = {}): McpPromptMetadata {
  checkMcpName('prompt', name)
  const names = new Set<string>()
  for (const argument of definition.arguments ?? []) {
    if (names.has(argument.name)) {
      throw new Error(`MCP prompt '${name}': duplicate argument '${argument.name}'`)
    }
    names.add(argument.name)
  }
  return { name, definition }
}
