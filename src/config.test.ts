import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import {
  decodeFastModeConfig,
  DEFAULT_CONFIG,
  DEFAULT_MODELS,
  loadFastModeConfig,
} from './config.ts'

const originalAgentDir = process.env['PI_CODING_AGENT_DIR']
const temporaryDirectories: string[] = []

afterEach(async () => {
  if (originalAgentDir === undefined) {
    delete process.env['PI_CODING_AGENT_DIR']
  } else {
    process.env['PI_CODING_AGENT_DIR'] = originalAgentDir
  }
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true })),
  )
})

function context(
  notifications: Array<{ message: string; level: string }>,
): ExtensionContext {
  return {
    hasUI: true,
    ui: {
      notify(message: string, level: string) {
        notifications.push({ message, level })
      },
    },
  } as unknown as ExtensionContext
}

async function useTemporaryAgentDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'fast-mode-test-'))
  temporaryDirectories.push(directory)
  process.env['PI_CODING_AGENT_DIR'] = directory
  return directory
}

describe('decodeFastModeConfig', () => {
  it('applies defaults to an empty object', () => {
    assert.deepEqual(decodeFastModeConfig({}), DEFAULT_CONFIG)
  })

  it('accepts partial and complete configuration while ignoring unknown keys', () => {
    assert.deepEqual(decodeFastModeConfig({ enabled: true, unknown: 1 }), {
      enabled: true,
      models: DEFAULT_MODELS,
      showStatus: true,
    })
    assert.deepEqual(
      decodeFastModeConfig({
        enabled: true,
        models: ['openai/custom'],
        showStatus: false,
      }),
      { enabled: true, models: ['openai/custom'], showStatus: false },
    )
  })

  for (const [name, value] of [
    ['non-object config', []],
    ['non-boolean enabled', { enabled: 'true' }],
    ['non-array models', { models: 'openai/model' }],
    ['non-string model', { models: ['openai/model', 1] }],
    ['non-boolean showStatus', { showStatus: 1 }],
  ] as const) {
    it(`rejects ${name}`, () => {
      assert.throws(() => decodeFastModeConfig(value), TypeError)
    })
  }
})

describe('loadFastModeConfig', () => {
  it('silently returns defaults when the file is missing', async () => {
    await useTemporaryAgentDir()
    const notifications: Array<{ message: string; level: string }> = []
    assert.deepEqual(
      await loadFastModeConfig(context(notifications)),
      DEFAULT_CONFIG,
    )
    assert.deepEqual(notifications, [])
  })

  it('loads a valid file', async () => {
    const directory = await useTemporaryAgentDir()
    await mkdir(join(directory, 'extensions'))
    await writeFile(
      join(directory, 'extensions', 'fast-mode.json'),
      JSON.stringify({
        enabled: true,
        models: ['openai/custom'],
        showStatus: false,
      }),
    )
    const notifications: Array<{ message: string; level: string }> = []
    assert.deepEqual(await loadFastModeConfig(context(notifications)), {
      enabled: true,
      models: ['openai/custom'],
      showStatus: false,
    })
    assert.deepEqual(notifications, [])
  })

  it('warns and returns defaults for malformed configuration', async () => {
    const directory = await useTemporaryAgentDir()
    await mkdir(join(directory, 'extensions'))
    await writeFile(join(directory, 'extensions', 'fast-mode.json'), '{not json')
    const notifications: Array<{ message: string; level: string }> = []
    assert.deepEqual(
      await loadFastModeConfig(context(notifications)),
      DEFAULT_CONFIG,
    )
    assert.equal(notifications.length, 1)
    assert.equal(notifications[0]?.level, 'warning')
    assert.match(
      notifications[0]?.message ?? '',
      /^Ignoring invalid fast-mode config:/,
    )
  })
})
