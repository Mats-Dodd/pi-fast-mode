import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_CONFIG, type FastModeConfig } from './config.ts'
import {
  applyFastMode,
  applyOpenAIPriorityTier,
  checkEligibility,
  type FastModeModel,
} from './logic.ts'

const model: FastModeModel = {
  provider: 'openai-codex',
  id: 'gpt-5.6-sol',
  api: 'openai-codex-responses',
}

const customConfig: FastModeConfig = {
  enabled: false,
  models: ['openai/custom'],
  showStatus: true,
}

describe('checkEligibility', () => {
  it('accepts configured models on both supported APIs', () => {
    assert.equal(checkEligibility(DEFAULT_CONFIG, model).eligible, true)
    assert.equal(
      checkEligibility(DEFAULT_CONFIG, {
        provider: 'openai',
        id: 'gpt-5.4',
        api: 'openai-responses',
      }).eligible,
      true,
    )
  })

  it('explains missing, unconfigured, and unsupported models', () => {
    assert.deepEqual(checkEligibility(DEFAULT_CONFIG, undefined), {
      eligible: false,
      message: 'no model is selected',
    })
    assert.deepEqual(checkEligibility(customConfig, model), {
      eligible: false,
      message: 'openai-codex/gpt-5.6-sol is not in the configured models',
    })
    assert.deepEqual(
      checkEligibility(
        { ...customConfig, models: ['openai/custom'] },
        { provider: 'openai', id: 'custom', api: 'other-api' },
      ),
      { eligible: false, message: 'the other-api API has no fast-mode support' },
    )
  })
})

describe('applyOpenAIPriorityTier', () => {
  it('returns a new priority payload without mutating the input', () => {
    const payload = { model: model.id, input: [] }
    const result = applyOpenAIPriorityTier(payload)
    assert.deepEqual(result, { ...payload, service_tier: 'priority' })
    assert.notEqual(result, payload)
    assert.equal(Object.hasOwn(payload, 'service_tier'), false)
  })

  it('preserves any existing own service tier', () => {
    assert.equal(applyOpenAIPriorityTier({ service_tier: 'default' }), undefined)
    assert.equal(applyOpenAIPriorityTier({ service_tier: undefined }), undefined)
  })
})

describe('applyFastMode', () => {
  it('applies only to enabled, matching, eligible requests', () => {
    const payload = { model: model.id, input: 'hello' }
    assert.deepEqual(applyFastMode(DEFAULT_CONFIG, true, payload, model), {
      ...payload,
      service_tier: 'priority',
    })
    assert.equal(applyFastMode(DEFAULT_CONFIG, false, payload, model), undefined)
    assert.equal(
      applyFastMode(DEFAULT_CONFIG, true, { ...payload, model: 'other' }, model),
      undefined,
    )
    assert.equal(applyFastMode(customConfig, true, payload, model), undefined)
    assert.equal(applyFastMode(DEFAULT_CONFIG, true, [], model), undefined)
  })

  it('does not overwrite an existing tier', () => {
    assert.equal(
      applyFastMode(
        DEFAULT_CONFIG,
        true,
        { model: model.id, service_tier: 'default' },
        model,
      ),
      undefined,
    )
  })
})
