/**
 * What the client mirror forgets when a route call never reaches the host.
 *
 * `lockedGroup` is published with a refusal so the creation page can open the
 * token box for the group the refusal names. A later transport failure is not
 * a vault refusal, and carrying the old group forward would open that box for
 * the wrong door. The catch in `send()` clears it alongside the error.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SshClientService } from '../src/client/service.js'

const group = { id: 'g-1', name: 'remote' }

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
  })
}

function stubFetch(impl: () => Promise<Response>): void {
  vi.stubGlobal('fetch', vi.fn(impl))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Leave the mirror holding a locked-group refusal from a previous call. */
async function withLockedRefusal(): Promise<SshClientService> {
  const service = new SshClientService(new Context())
  stubFetch(async () => jsonResponse({
    devices: [], bindings: [], error: '分组「remote」已锁定', lockedGroup: group,
  }))
  await expect(service.bind('s-1', 'd-1')).rejects.toThrow('已锁定')
  expect(service.getSnapshot().lockedGroup).toEqual(group)
  return service
}

describe('a transport failure in the SSH client mirror', () => {
  it('clears the previous locked group and publishes the transport error', async () => {
    const service = await withLockedRefusal()
    stubFetch(async () => { throw new Error('network down') })

    await service.load()

    const snapshot = service.getSnapshot()
    expect(snapshot.error).toBe('network down')
    expect(snapshot.lockedGroup).toBeUndefined()
  })

  it('clears the locked group on a strict call too, after rethrowing the reason', async () => {
    const service = await withLockedRefusal()
    stubFetch(async () => { throw new Error('socket closed') })

    await expect(service.unlock(group.id, 'tok')).rejects.toThrow('socket closed')

    const snapshot = service.getSnapshot()
    expect(snapshot.error).toBe('socket closed')
    expect(snapshot.lockedGroup).toBeUndefined()
  })

  it('clears the locked group when a later reply carries none', async () => {
    const service = await withLockedRefusal()
    stubFetch(async () => jsonResponse({ devices: [], bindings: [] }))

    await service.load()

    const snapshot = service.getSnapshot()
    expect(snapshot.error).toBeUndefined()
    expect(snapshot.lockedGroup).toBeUndefined()
    expect(snapshot.loaded).toBe(true)
  })
})
