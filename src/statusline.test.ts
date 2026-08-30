import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { setStatuslineSegment } from './statusline.ts'

const keys = ['test-fast-mode', 'test-speed']
let widget: unknown

const context = {
  hasUI: true,
  ui: {
    setWidget(_key: string, value: unknown) {
      widget = value
    },
  },
} as unknown as ExtensionContext

afterEach(() => {
  for (const key of keys) {
    setStatuslineSegment(context, key, undefined)
  }
  widget = undefined
})

function render(width: number): string {
  assert.equal(typeof widget, 'function')
  const factory = widget as (
    tui: undefined,
    theme: { fg: (color: string, text: string) => string },
  ) => { render: (columns: number) => string[] }
  const component = factory(undefined, {
    fg: (_color: string, text: string) => text,
  })
  return component.render(width)[0] ?? ''
}

describe('shared status line', () => {
  it('shares and aligns independently registered plugin segments', () => {
    setStatuslineSegment(context, keys[1]!, { text: '10 t/s', align: 'left' })
    setStatuslineSegment(context, keys[0]!, { text: '[fast mode]', align: 'right' })
    assert.equal(render(24), ' 10 t/s      [fast mode]')
  })

  it('sorts segments by key and truncates the combined fallback by code point', () => {
    setStatuslineSegment(context, keys[1]!, { text: 'speed', align: 'left' })
    setStatuslineSegment(context, keys[0]!, { text: '⚡fast', align: 'left' })
    assert.equal(render(11), ' ⚡fast · sp')
  })

  it('removes the widget when the final segment is deleted', () => {
    setStatuslineSegment(context, keys[0]!, { text: '[fast mode]', align: 'right' })
    setStatuslineSegment(context, keys[0]!, undefined)
    assert.equal(widget, undefined)
  })
})
