# pi-fast-mode

A zero-runtime-dependency [Pi](https://pi.dev) extension that requests OpenAI's
priority service tier for configured models. Priority inference is faster and costs
more than the default tier.

This standalone repository is derived from
[`@pi-plugins/fast-mode`](https://github.com/k3dom/pi-plugins/tree/main/plugins/fast-mode)
and retains its MIT license. It removes the Effect runtime dependency so loading the
extension does not add a large module graph to Pi startup.

## Install

Install the pinned Git release:

```bash
pi install git:github.com/Mats-Dodd/pi-fast-mode@v1.0.1
```

Because the source is pinned to a tag, `pi update --extensions` will not replace it.
Move to a future release explicitly by installing its new tag.

## Usage

```text
/fast          # toggle fast mode for this session
/fast on       # enable
/fast off      # disable
/fast status   # report the current state and eligibility
```

Start Pi with fast mode enabled:

```bash
pi --fast
```

When fast mode is active for the selected model, `[fast mode]` appears on the shared
status line above the editor.

## Supported APIs

| Provider API             | Request change             |
| ------------------------ | -------------------------- |
| `openai-responses`       | `service_tier: "priority"` |
| `openai-codex-responses` | `service_tier: "priority"` |

The extension does not overwrite an existing `service_tier` value.

## Configuration

Optional configuration lives at `$PI_CODING_AGENT_DIR/extensions/fast-mode.json`, or
`~/.pi/agent/extensions/fast-mode.json` by default:

```json
{
  "enabled": false,
  "models": [
    "openai/gpt-5.4",
    "openai/gpt-5.5",
    "openai/gpt-5.6-sol",
    "openai/gpt-5.6-terra",
    "openai/gpt-5.6-luna",
    "openai-codex/gpt-5.4",
    "openai-codex/gpt-5.5",
    "openai-codex/gpt-5.6-sol",
    "openai-codex/gpt-5.6-terra",
    "openai-codex/gpt-5.6-luna"
  ],
  "showStatus": true
}
```

- `enabled`: initial state for each session.
- `models`: exact `provider/model-id` values eligible for fast mode.
- `showStatus`: whether to show the active status indicator.

A missing file silently uses defaults. Invalid configuration produces a warning and
falls back to defaults.

## Development

```bash
npm install
npm run ci
```

The committed `dist/` output is required because Pi's Git package installer installs
runtime dependencies but does not run a build.
