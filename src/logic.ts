import type { FastModeConfig } from './config.ts'

export interface FastModeModel {
  readonly provider: string
  readonly id: string
  readonly api: string
}

export type Payload = Record<string, unknown>

type Applicator = (payload: Payload) => Payload | undefined

export type Eligibility =
  | { readonly eligible: true; readonly apply: Applicator }
  | { readonly eligible: false; readonly message: string }

function modelKey(model: FastModeModel): string {
  return `${model.provider}/${model.id}`
}

export function isObject(input: unknown): input is Payload {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

export function applyOpenAIPriorityTier(payload: Payload): Payload | undefined {
  return Object.hasOwn(payload, 'service_tier')
    ? undefined
    : { ...payload, service_tier: 'priority' }
}

const FAST_APPLICATORS: Readonly<Record<string, Applicator>> = {
  'openai-responses': applyOpenAIPriorityTier,
  'openai-codex-responses': applyOpenAIPriorityTier,
}

export function checkEligibility(
  config: FastModeConfig,
  model: FastModeModel | undefined,
): Eligibility {
  if (model === undefined) {
    return { eligible: false, message: 'no model is selected' }
  }

  const key = modelKey(model)
  if (!config.models.includes(key)) {
    return { eligible: false, message: `${key} is not in the configured models` }
  }

  const apply = FAST_APPLICATORS[model.api]
  if (apply === undefined) {
    return {
      eligible: false,
      message: `the ${model.api} API has no fast-mode support`,
    }
  }

  return { eligible: true, apply }
}

/** Return a replacement request payload when fast mode applies. */
export function applyFastMode(
  config: FastModeConfig,
  enabled: boolean,
  payload: unknown,
  model: FastModeModel | undefined,
): Payload | undefined {
  if (
    !enabled ||
    model === undefined ||
    !isObject(payload) ||
    payload['model'] !== model.id
  ) {
    return undefined
  }

  const eligibility = checkEligibility(config, model)
  return eligibility.eligible ? eligibility.apply(payload) : undefined
}
