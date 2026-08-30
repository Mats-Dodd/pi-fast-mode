import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'

export const DEFAULT_MODELS = [
  'openai/gpt-5.4',
  'openai/gpt-5.5',
  'openai/gpt-5.6-sol',
  'openai/gpt-5.6-terra',
  'openai/gpt-5.6-luna',
  'openai-codex/gpt-5.4',
  'openai-codex/gpt-5.5',
  'openai-codex/gpt-5.6-sol',
  'openai-codex/gpt-5.6-terra',
  'openai-codex/gpt-5.6-luna',
] as const

export interface FastModeConfig {
  readonly enabled: boolean
  readonly models: readonly string[]
  readonly showStatus: boolean
}

export const DEFAULT_CONFIG: FastModeConfig = {
  enabled: false,
  models: DEFAULT_MODELS,
  showStatus: true,
}

function isObject(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

/** Decode the small public config surface without pulling in a schema runtime. */
export function decodeFastModeConfig(input: unknown): FastModeConfig {
  if (!isObject(input)) {
    throw new TypeError('expected a JSON object')
  }

  const enabled = input['enabled'] ?? DEFAULT_CONFIG.enabled
  const models = input['models'] ?? DEFAULT_CONFIG.models
  const showStatus = input['showStatus'] ?? DEFAULT_CONFIG.showStatus

  if (typeof enabled !== 'boolean') {
    throw new TypeError('"enabled" must be a boolean')
  }
  if (
    !Array.isArray(models) ||
    !models.every((model) => typeof model === 'string')
  ) {
    throw new TypeError('"models" must be an array of strings')
  }
  if (typeof showStatus !== 'boolean') {
    throw new TypeError('"showStatus" must be a boolean')
  }

  return { enabled, models, showStatus }
}

function getAgentDir(): string {
  const configured = process.env['PI_CODING_AGENT_DIR']
  if (configured === undefined || configured.length === 0) {
    return join(homedir(), '.pi', 'agent')
  }
  if (configured === '~') {
    return homedir()
  }
  if (
    configured.startsWith('~/') ||
    (process.platform === 'win32' && configured.startsWith('~\\'))
  ) {
    return join(homedir(), configured.slice(2))
  }
  return configured
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message || error.name : String(error)
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

/** Missing config is normal; malformed or unreadable config warns and falls back. */
export async function loadFastModeConfig(
  ctx: ExtensionContext,
): Promise<FastModeConfig> {
  const file = join(getAgentDir(), 'extensions', 'fast-mode.json')
  try {
    const contents = await readFile(file, 'utf8')
    return decodeFastModeConfig(JSON.parse(contents))
  } catch (error) {
    if (isNotFound(error)) {
      return DEFAULT_CONFIG
    }
    if (ctx.hasUI) {
      ctx.ui.notify(
        `Ignoring invalid fast-mode config: ${errorMessage(error)}`,
        'warning',
      )
    }
    return DEFAULT_CONFIG
  }
}
