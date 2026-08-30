import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import fastMode from './index.ts'

type Callback = (event: any, context: any) => any

it('registers its public surface and drives requests through commands', async () => {
  const handlers = new Map<string, Callback>()
  const commands = new Map<string, any>()
  let registeredFlag: any
  const api = {
    on(name: string, handler: Callback) {
      handlers.set(name, handler)
    },
    registerFlag(_name: string, flag: unknown) {
      registeredFlag = flag
    },
    registerCommand(name: string, command: unknown) {
      commands.set(name, command)
    },
    getFlag() {
      return false
    },
  } as unknown as ExtensionAPI

  fastMode(api)
  assert.deepEqual(registeredFlag, {
    description: 'Start with fast mode enabled',
    type: 'boolean',
    default: false,
  })
  assert.deepEqual(commands.get('fast').getArgumentCompletions('o'), [
    { value: 'on', label: 'on' },
    { value: 'off', label: 'off' },
  ])
  assert.equal(commands.get('fast').getArgumentCompletions('missing'), null)

  const directory = await mkdtemp(join(tmpdir(), 'fast-mode-index-test-'))
  const originalAgentDir = process.env['PI_CODING_AGENT_DIR']
  process.env['PI_CODING_AGENT_DIR'] = directory
  const notifications: Array<{ message: string; level: string }> = []
  const context = {
    hasUI: false,
    model: {
      provider: 'openai-codex',
      id: 'gpt-5.6-sol',
      name: 'GPT 5.6 Sol',
      api: 'openai-codex-responses',
    },
    ui: {
      notify(message: string, level: string) {
        notifications.push({ message, level })
      },
    },
  }

  try {
    await handlers.get('session_start')?.({}, context)
    assert.equal(
      handlers.get('before_provider_request')?.(
        { payload: { model: 'gpt-5.6-sol' } },
        context,
      ),
      undefined,
    )

    await commands.get('fast').handler('on', context)
    assert.deepEqual(
      handlers.get('before_provider_request')?.(
        { payload: { model: 'gpt-5.6-sol' } },
        context,
      ),
      { model: 'gpt-5.6-sol', service_tier: 'priority' },
    )
    assert.equal(notifications.at(-1)?.message, 'Fast mode is on for GPT 5.6 Sol.')

    await commands.get('fast').handler('off', context)
    assert.equal(
      handlers.get('before_provider_request')?.(
        { payload: { model: 'gpt-5.6-sol' } },
        context,
      ),
      undefined,
    )

    await commands.get('fast').handler('invalid', context)
    assert.deepEqual(notifications.at(-1), {
      message: 'Usage: /fast [on|off|status]',
      level: 'warning',
    })
  } finally {
    if (originalAgentDir === undefined) {
      delete process.env['PI_CODING_AGENT_DIR']
    } else {
      process.env['PI_CODING_AGENT_DIR'] = originalAgentDir
    }
    await rm(directory, { recursive: true })
  }
})
