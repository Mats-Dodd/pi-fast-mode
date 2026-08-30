import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { DEFAULT_CONFIG, loadFastModeConfig } from './config.ts'
import { applyFastMode, checkEligibility } from './logic.ts'
import { setStatuslineSegment } from './statusline.ts'

const EXTENSION_ID = 'fast-mode'
const COMMAND_ARGS = ['on', 'off', 'status'] as const
/** Status-line segment shown above the editor while fast mode is active. */
const SEGMENT_KEY = EXTENSION_ID
const SEGMENT_LABEL = '[fast mode]'

export default function fastMode(pi: ExtensionAPI) {
  let config = DEFAULT_CONFIG
  let enabled = false

  function updateStatus(ctx: ExtensionContext): void {
    if (!ctx.hasUI) {
      return
    }

    const active =
      config.showStatus && enabled && checkEligibility(config, ctx.model).eligible
    setStatuslineSegment(
      ctx,
      SEGMENT_KEY,
      active ? { text: SEGMENT_LABEL, align: 'right' } : undefined,
    )
  }

  function notifyState(ctx: ExtensionContext): void {
    const model = ctx.model
    const name = model?.name ?? '(none)'
    const eligibility = checkEligibility(config, model)
    let message: string
    if (!enabled) {
      message = `Fast mode is off. Current model: ${name}.`
    } else if (eligibility.eligible) {
      message = `Fast mode is on for ${name}.`
    } else {
      const models = config.models.join(', ') || 'none'
      message = `Fast mode is on, but inactive: ${eligibility.message}. Configured models: ${models}.`
    }
    ctx.ui.notify(message, 'info')
  }

  pi.on('session_start', async (_event, ctx) => {
    config = await loadFastModeConfig(ctx)
    enabled = pi.getFlag('fast') === true || config.enabled
    updateStatus(ctx)
  })

  pi.on('model_select', (_event, ctx) => {
    updateStatus(ctx)
  })

  pi.on('before_provider_request', (event, ctx) => {
    return applyFastMode(config, enabled, event.payload, ctx.model)
  })

  pi.registerFlag('fast', {
    description: 'Start with fast mode enabled',
    type: 'boolean',
    default: false,
  })

  pi.registerCommand('fast', {
    description:
      'Toggle fast mode (faster, costlier inference) for configured models',
    getArgumentCompletions: (prefix) => {
      const items = COMMAND_ARGS.filter((arg) => arg.startsWith(prefix)).map(
        (arg) => ({
          value: arg,
          label: arg,
        }),
      )
      return items.length > 0 ? items : null
    },
    handler: async (args, ctx) => {
      const command = args.trim().toLowerCase()
      switch (command) {
        case '':
          enabled = !enabled
          updateStatus(ctx)
          notifyState(ctx)
          break
        case 'on':
          enabled = true
          updateStatus(ctx)
          notifyState(ctx)
          break
        case 'off':
          enabled = false
          updateStatus(ctx)
          notifyState(ctx)
          break
        case 'status':
          notifyState(ctx)
          break
        default:
          ctx.ui.notify('Usage: /fast [on|off|status]', 'warning')
      }
    },
  })
}
