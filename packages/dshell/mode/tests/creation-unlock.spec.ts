/**
 * The creation page's answer to a locked vault group.
 *
 * Picking a device whose credential sits behind a locked group used to send the
 * reader off to the plugins panel. The token box belongs on the page that asked
 * for the device instead, so the refusal is classified here, the dialog is
 * rendered with a password field and a way to continue, and the bind is retried
 * once the group opens.
 */

// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

// dsh's Modal portals into document.body and owns focus trapping; the dialog's
// own markup and handlers are what these tests pin, so the portal is replaced
// by an equivalent wrapper that still renders closeLabel/description/footer and
// forwards onClose.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement: h } = await import('react')
  return {
    Modal: (props: {
      title: string
      description?: string
      closeLabel?: string
      onClose?: () => void
      children?: unknown
      footer?: unknown
    }) => h('div', { role: 'dialog', 'aria-label': props.title },
      h('button', { type: 'button', 'aria-label': props.closeLabel, onClick: props.onClose }, '×'),
      h('h2', null, props.title),
      props.description === undefined ? null : h('p', null, props.description),
      props.children,
      props.footer),
    Button: (props: { disabled?: boolean; onClick?: () => void; children?: unknown }) =>
      h('button', { type: 'button', disabled: props.disabled, onClick: props.onClick }, props.children),
  }
})

import {
  CreationPanel, UnlockDialog, bindRefusal,
  type CreationPanelSeat, type UnlockRequest,
} from '../src/client/creation-panel.js'
import type { DeviceChoiceSeat } from '../src/client/terminal-mode-switch.js'

/** The shipped Chinese strings, so the assertions read the way the reader sees them. */
const ZH: Readonly<Record<string, string>> = {
  'creation.title': '新建终端会话',
  'creation.local': '本机',
  'creation.connecting': '正在连接',
  'creation.connectingHint': '首次连接会在设备上准备目录与 helper，可能需要一会儿',
  'creation.connected': '已连接',
  'creation.unlock.title': '解锁「{name}」',
  'creation.unlock.detail': '设备「{device}」的凭据保存在加密分组「{name}」里，该分组当前已锁定。输入令牌解锁后会继续连接。',
  'creation.unlock.field': '解密令牌',
  'creation.unlock.placeholder': '输入分组令牌',
  'creation.unlock.confirm': '解锁并继续',
  'creation.unlock.cancel': '取消',
  'creation.unlock.close': '关闭',
  'creation.unlock.cancelled': '「{name}」仍处于锁定状态；再次选择该设备可重新输入令牌',
  'creation.mode': 'Agent 模式',
  'preset.standard': '标准模式',
}

/** A translator that interpolates the named parameters, like the shipped one. */
const t = ((key: string, params?: Record<string, string | number>) => {
  const template = ZH[key] ?? key
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`))
}) as TranslateNS<'dshellMode'>

const group = { id: 'g-1', name: 'remote' }
const device = { id: 'd-1', name: 'build-box' }
const request: UnlockRequest = { group, device }

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

function render(element: ReactElement): void {
  act(() => { root.render(element) })
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

function renderDialog(props: {
  onUnlock?: (token: string) => Promise<void>
  onClose?: () => void
} = {}): void {
  render(createElement(UnlockDialog, {
    request,
    onUnlock: props.onUnlock ?? (() => Promise.resolve()),
    onClose: props.onClose ?? (() => {}),
    t,
  }))
}

function input(): HTMLInputElement {
  const field = container.querySelector<HTMLInputElement>('input[type="password"]')
  if (field === null) throw new Error('password input not rendered')
  return field
}

function buttonByText(text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll<HTMLButtonElement>('button')]
    .find(candidate => candidate.textContent?.trim() === text)
  if (button === undefined) throw new Error(`button not found: ${text}`)
  return button
}

async function changeInput(field: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    // React tracks the last value it wrote; going through the native setter
    // makes the input event look like a user edit instead of a no-op.
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(field, value)
    field.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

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
      request,
      onUnlock: () => Promise.resolve(),
      onClose: () => {},
      t,
    }))
    expect(markup).toContain('解锁「remote」')
    expect(markup).toContain('设备「build-box」的凭据保存在加密分组「remote」里')
    expect(markup).toContain('解锁并继续')
    expect(markup).toContain('type="password"')
    expect(markup).toContain('data-modal-autofocus="true"')
  })
})

describe('the unlock dialog', () => {
  it('does not submit on an Enter that commits an IME composition', async () => {
    const onUnlock = vi.fn(async () => {})
    renderDialog({ onUnlock })
    const field = input()
    await changeInput(field, 'mi-ma')

    await act(async () => {
      field.dispatchEvent(new window.CompositionEvent('compositionstart', { bubbles: true }))
    })
    const composingEnter = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => { field.dispatchEvent(composingEnter) })
    expect(onUnlock).not.toHaveBeenCalled()
    expect(composingEnter.defaultPrevented).toBe(false)

    await act(async () => {
      field.dispatchEvent(new window.CompositionEvent('compositionend', { bubbles: true }))
    })
    const committedEnter = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => { field.dispatchEvent(committedEnter) })
    await flush()
    expect(onUnlock).toHaveBeenCalledTimes(1)
    expect(onUnlock).toHaveBeenCalledWith('mi-ma')
    expect(committedEnter.defaultPrevented).toBe(true)
  })

  it('ignores Enter when the native event is still composing or carries keyCode 229', async () => {
    const onUnlock = vi.fn(async () => {})
    renderDialog({ onUnlock })
    const field = input()
    await changeInput(field, 'abc')

    const nativeComposing = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(nativeComposing, 'isComposing', { value: true })
    await act(async () => { field.dispatchEvent(nativeComposing) })

    const legacyIme = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(legacyIme, 'keyCode', { value: 229 })
    await act(async () => { field.dispatchEvent(legacyIme) })

    expect(onUnlock).not.toHaveBeenCalled()
    expect(nativeComposing.defaultPrevented).toBe(false)
    expect(legacyIme.defaultPrevented).toBe(false)
  })

  it('keeps the dialog open with the host refusal on a wrong token, then retries', async () => {
    const onUnlock = vi.fn()
      .mockRejectedValueOnce(new Error('令牌不正确'))
      .mockResolvedValueOnce(undefined)
    renderDialog({ onUnlock })
    const field = input()
    await changeInput(field, 'wrong')

    await act(async () => { buttonByText('解锁并继续').click() })
    await flush()

    expect(onUnlock).toHaveBeenCalledWith('wrong')
    expect(field.value).toBe('wrong')
    expect(field.disabled).toBe(false)
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('令牌不正确')
    expect(buttonByText('解锁并继续').disabled).toBe(false)

    // Editing the token clears the old refusal before the next attempt.
    await changeInput(field, 'right')
    expect(container.querySelector('[role="alert"]')).toBeNull()
    await act(async () => { buttonByText('解锁并继续').click() })
    await flush()
    expect(onUnlock).toHaveBeenLastCalledWith('right')
  })

  it('disables the field and every dismissal while unlocking is in flight', async () => {
    let settle!: () => void
    const pending = new Promise<void>(resolve => { settle = resolve })
    const onUnlock = vi.fn(() => pending)
    const onClose = vi.fn()
    renderDialog({ onUnlock, onClose })
    const field = input()
    await changeInput(field, 'tok')

    await act(async () => { buttonByText('解锁并继续').click() })
    expect(field.disabled).toBe(true)
    expect(buttonByText('解锁并继续').disabled).toBe(true)
    expect(buttonByText('取消').disabled).toBe(true)

    const close = container.querySelector<HTMLButtonElement>('button[aria-label="关闭"]')
    if (close === null) throw new Error('close button not rendered')
    await act(async () => {
      close.click()
      buttonByText('取消').click()
    })
    expect(onClose).not.toHaveBeenCalled()

    await act(async () => {
      settle()
      await pending
    })
    await flush()
    expect(field.disabled).toBe(false)
    expect(buttonByText('取消').disabled).toBe(false)
    await act(async () => { close.click() })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('lets the reader dismiss the dialog with cancel or the close button', async () => {
    const onClose = vi.fn()
    renderDialog({ onClose })
    await act(async () => { buttonByText('取消').click() })
    expect(onClose).toHaveBeenCalledTimes(1)
    const close = container.querySelector<HTMLButtonElement>('button[aria-label="关闭"]')
    if (close === null) throw new Error('close button not rendered')
    await act(async () => { close.click() })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('the creation page with a locked device', () => {
  interface DeviceState {
    devices: readonly { readonly id: string; readonly name: string }[]
    bindings: readonly { readonly sessionId: string; readonly deviceId: string; readonly remoteRoot?: string; readonly mount?: string }[]
    lockedGroup: { readonly id: string; readonly name: string } | undefined
    hiddenDevices: readonly string[]
    allDevices: readonly { readonly id: string; readonly name: string }[]
  }

  function harness(options: { readonly unlockFails?: boolean } = {}) {
    let state: DeviceState = {
      devices: [device],
      bindings: [],
      lockedGroup: undefined,
      hiddenDevices: [],
      allDevices: [device],
    }
    const listeners = new Set<() => void>()
    const publish = (patch: Partial<DeviceState>): void => {
      state = { ...state, ...patch }
      for (const listener of [...listeners]) listener()
    }
    let locked = true
    const bind = vi.fn(async (sessionId: string, deviceId: string | null) => {
      if (deviceId === device.id) {
        if (locked) {
          publish({ lockedGroup: group, bindings: [] })
          throw new Error('分组「remote」已锁定')
        }
        publish({ lockedGroup: undefined, bindings: [{ sessionId, deviceId, mount: '/mnt/remote' }] })
        return
      }
      publish({ lockedGroup: undefined, bindings: [] })
    })
    const unlock = vi.fn(async (groupId: string, token: string) => {
      if (options.unlockFails === true || groupId !== group.id || token !== 'right-token') {
        publish({ lockedGroup: group })
        throw new Error('令牌不正确')
      }
      locked = false
      publish({ lockedGroup: undefined })
    })
    const seat: DeviceChoiceSeat = {
      snapshot: () => state,
      bind,
      unlock,
      subscribe: listener => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    }
    const presets = {
      list: vi.fn(async () => [{ id: 'standard', name: '' }]),
      select: vi.fn(async () => {}),
    }
    const sessionSnapshot = { byId: {} }
    const sessions = {
      list: {
        subscribe: () => () => {},
        getSnapshot: () => sessionSnapshot,
      },
    } as unknown as ISessions
    const props: CreationPanelSeat & { t: typeof t } = {
      sessionId: 's-1' as SessionId,
      sessions,
      device: seat,
      presets,
      t,
    }
    return { bind, unlock, presets, props }
  }

  async function renderPanel(props: CreationPanelSeat & { t: typeof t }): Promise<void> {
    await act(async () => {
      root.render(createElement(CreationPanel, props))
      await Promise.resolve()
    })
  }

  async function chooseDevice(): Promise<void> {
    const chips = container.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]')
    const place = chips[0]
    if (place === undefined) throw new Error('place chip not rendered')
    await act(async () => { place.click() })
    const item = [...container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find(candidate => candidate.textContent === device.name)
    if (item === undefined) throw new Error('device item not rendered')
    await act(async () => { item.click() })
    await flush()
  }

  it('opens the token box inline, retries the bind after unlocking, and reports the mount', async () => {
    const { bind, unlock, props } = harness()
    await renderPanel(props)
    await chooseDevice()

    expect(bind).toHaveBeenCalledTimes(1)
    expect(bind).toHaveBeenCalledWith('s-1', device.id)
    const dialog = container.querySelector('[role="dialog"]')
    expect(dialog?.getAttribute('aria-label')).toBe('解锁「remote」')
    expect(dialog?.textContent).toContain('设备「build-box」的凭据保存在加密分组「remote」里')

    const field = input()
    await changeInput(field, 'wrong-token')
    await act(async () => { buttonByText('解锁并继续').click() })
    await flush()
    expect(unlock).toHaveBeenCalledWith(group.id, 'wrong-token')
    expect(bind).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('令牌不正确')
    expect(input().value).toBe('wrong-token')

    await changeInput(input(), 'right-token')
    await act(async () => { buttonByText('解锁并继续').click() })
    await flush()
    expect(unlock).toHaveBeenLastCalledWith(group.id, 'right-token')
    expect(bind).toHaveBeenCalledTimes(2)
    expect(bind).toHaveBeenLastCalledWith('s-1', device.id)
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(container.textContent).toContain('已连接 build-box · /mnt/remote')
  })

  it('closes the token box on cancel and says the group is still locked', async () => {
    const { bind, unlock, props } = harness({ unlockFails: true })
    await renderPanel(props)
    await chooseDevice()
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()

    await act(async () => { buttonByText('取消').click() })
    await flush()
    expect(unlock).not.toHaveBeenCalled()
    expect(bind).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(container.textContent).toContain('「remote」仍处于锁定状态；再次选择该设备可重新输入令牌')
  })
})
