/**
 * The creation page's answer to a locked vault group.
 *
 * Picking a device whose credential sits behind a locked group used to send the
 * reader off to the plugins panel. The token box belongs on the page that asked
 * for the device instead, so the refusal is classified here and the dialog is
 * rendered with a password field and a way to continue.
 */

import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'

// dsh's Modal portals into document.body, which plain Node does not have. The
// dialog's own markup is what these tests pin, so the portal is replaced by an
// equivalent wrapper.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement: h } = await import('react')
  return {
    Modal: (props: { title: string; description?: string; children?: unknown; footer?: unknown }) =>
      h('div', { role: 'dialog', 'aria-label': props.title },
        props.description === undefined ? null : h('p', null, props.description),
        props.children,
        props.footer),
    Button: (props: { disabled?: boolean; onClick?: () => void; children?: unknown }) =>
      h('button', { type: 'button', disabled: props.disabled, onClick: props.onClick }, props.children),
  }
})

import { UnlockDialog, bindRefusal } from '../src/client/creation-panel.js'

const t = ((key: string) => key) as TranslateNS<'dshellMode'>
const group = { id: 'g-1', name: 'remote' }

describe('a device whose credential sits behind a locked group', () => {
  it('turns the refusal into an unlock request on the page, not a trip to settings', () => {
    expect(bindRefusal(new Error('locked'), { lockedGroup: group }))
      .toEqual({ kind: 'locked', group })
  })

  it('keeps any other refusal as a plain failure line', () => {
    expect(bindRefusal(new Error('unreachable'), { lockedGroup: undefined }))
      .toEqual({ kind: 'failed', message: 'unreachable' })
  })

  it('renders a password box with the group named and a continue action', () => {
    const markup = renderToStaticMarkup(createElement(UnlockDialog, {
      request: { group, device: { id: 'd-1', name: '43.138.57.105' } },
      onUnlock: () => Promise.resolve(),
      onClose: () => {},
      t,
    }))
    expect(markup).toContain('creation.unlock.title')
    expect(markup).toContain('creation.unlock.detail')
    expect(markup).toContain('creation.unlock.confirm')
    expect(markup).toContain('type="password"')
    expect(markup).toContain('data-modal-autofocus="true"')
  })
})
