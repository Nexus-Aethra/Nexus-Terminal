/**
 * The device registry's helper-status durability: old documents still load,
 * successful installs survive a restart, and a connection edit retires the
 * stale status so a later check starts from `absent` again.
 */

import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { DeviceStore } from '../src/devices.js'
import { CredentialStore } from '../src/credentials.js'
import { SecretVault } from '../src/vault.js'
import { DshellDeviceRegistry } from '../src/registry.js'

const translate = (key: string) => key

/**
 * Give one data root a vault holding a single password credential.
 *
 * A device cannot be created without a reference any more, so every fixture
 * that creates one needs something to point at — and the credential lives in
 * the same directory the store reads, because a reference to a credential in
 * some other directory is just a string.
 * @param root - the data root the store will read.
 * @returns the credential's id.
 */
async function credentialIn(root: string): Promise<string> {
  await mkdir(root, { recursive: true })
  const vault = new SecretVault(() => root)
  const group = await vault.createGroup('plain', null)
  const credential = await new CredentialStore(() => root, vault).save({
    group: group.id, name: 'pw', kind: 'password', secret: 'hunter2',
  })
  return credential.id
}

describe('DeviceStore helper status', () => {
  it('reads legacy documents that do not carry helper status', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dshell-devices-'))
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'devices.json'), JSON.stringify({
      devices: [
        { id: 'legacy', host: '10.0.0.1', user: 'root', name: '', port: 22, remoteRoot: '~', auth: 'key' },
      ],
    }, null, 2), 'utf8')
    const store = new DeviceStore(() => root, new CredentialStore(() => root, new SecretVault(() => root)), new DshellDeviceRegistry())
    const devices = await store.list()
    expect(devices.filter(device => device.builtin !== true)).toHaveLength(1)
    expect(devices[0].helper).toBeUndefined()
  })

  it('round-trips a verified helper status and keeps it across reloads', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dshell-devices-'))
    await mkdir(root, { recursive: true })
    const credentialId = await credentialIn(root)
    const store = new DeviceStore(() => root, new CredentialStore(() => root, new SecretVault(() => root)), new DshellDeviceRegistry())
    const saved = await store.save({
      name: 'device-1', host: '10.0.0.2', port: 22, user: 'pi', remoteRoot: '~/app', auth: 'key', credentialId,
    }, translate)
    expect(saved.helper).toBeUndefined()

    // Simulate the install/verification path persisting a status.
    const status = {
      state: 'present' as const,
      onDevice: 'abcd',
      expected: 'abcd',
      path: '/home/pi/.dshell/helper/helper-abcd.mjs',
      message: 'verified',
    }
    await writeFile(join(root, 'devices.json'), JSON.stringify({
      devices: [
        { ...saved, helper: status },
      ],
    }, null, 2), 'utf8')

    const reloaded = new DeviceStore(() => root, new CredentialStore(() => root, new SecretVault(() => root)), new DshellDeviceRegistry())
    const devices = await reloaded.list()
    expect(devices.filter(device => device.builtin !== true)).toHaveLength(1)
    expect(devices[0].helper).toEqual(status)
  })

  it('retires helper status when the connection string changes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dshell-devices-'))
    await mkdir(root, { recursive: true })
    const credentialId = await credentialIn(root)
    const store = new DeviceStore(() => root, new CredentialStore(() => root, new SecretVault(() => root)), new DshellDeviceRegistry())
    const saved = await store.save({
      name: 'device-1', host: '10.0.0.2', port: 22, user: 'pi', remoteRoot: '~/app', auth: 'key', credentialId,
    }, translate)
    await writeFile(join(root, 'devices.json'), JSON.stringify({
      devices: [
        {
          ...saved,
          helper: {
            state: 'present',
            onDevice: 'abcd',
            expected: 'abcd',
            path: '/home/pi/.dshell/helper/helper-abcd.mjs',
            message: 'verified',
          },
        },
      ],
    }, null, 2), 'utf8')

    await store.save({
      id: saved.id,
      name: 'device-1',
      host: '10.0.0.3',
      port: 2222,
      user: 'pi',
      remoteRoot: '~/app',
      auth: 'key',
    }, translate)

    const refreshed = new DeviceStore(() => root, new CredentialStore(() => root, new SecretVault(() => root)), new DshellDeviceRegistry())
    const devices = await refreshed.list()
    expect(devices.filter(device => device.builtin !== true)).toHaveLength(1)
    expect(devices[0].helper).toBeUndefined()
  })

  it('keeps a recorded reason across a reload, and drops one it cannot read', async () => {
    // The reason is the machine-readable half of the status — the card says
    // what still works on a device by reading it, not by matching the prose —
    // so it is validated exactly the way `state` is: a document a hand edit
    // spoiled must read as "no cause recorded", not hand the card a word it
    // has no sentence for.
    const root = await mkdtemp(join(tmpdir(), 'dshell-devices-'))
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'devices.json'), JSON.stringify({
      devices: [
        {
          id: 'no-node', host: '10.0.0.3', user: 'pi', name: '', port: 22, remoteRoot: '~', auth: 'key',
          helper: { state: 'absent', expected: 'abcd', message: 'no node', reason: 'noNode' },
        },
        {
          id: 'spoiled', host: '10.0.0.4', user: 'pi', name: '', port: 22, remoteRoot: '~', auth: 'key',
          helper: { state: 'absent', expected: 'abcd', message: 'no node', reason: 'no such reason' },
        },
      ],
    }, null, 2), 'utf8')
    const store = new DeviceStore(() => root, new CredentialStore(() => root, new SecretVault(() => root)), new DshellDeviceRegistry())

    const devices = await store.list()

    expect(devices.find(device => device.id === 'no-node')?.helper?.reason).toBe('noNode')
    // Only the reason is dropped: the state beside it still reads.
    expect(devices.find(device => device.id === 'spoiled')?.helper?.reason).toBeUndefined()
    expect(devices.find(device => device.id === 'spoiled')?.helper?.state).toBe('absent')
  })
})

describe('DeviceStore credential references', () => {
  /** A store whose vault holds one plain group with one password credential. */
  async function storeWithCredential(): Promise<{ store: DeviceStore; credentialId: string }> {
    const root = await mkdtemp(join(tmpdir(), 'dshell-devices-'))
    await mkdir(root, { recursive: true })
    const vault = new SecretVault(() => root)
    const credentials = new CredentialStore(() => root, vault)
    const group = await vault.createGroup('plain', null)
    const credential = await credentials.save({
      group: group.id, name: 'pw', kind: 'password', secret: 'hunter2',
    })
    return { store: new DeviceStore(() => root, credentials, new DshellDeviceRegistry()), credentialId: credential.id }
  }

  const base = { name: 'device-1', host: '10.0.0.9', port: 22, user: 'root', remoteRoot: '~' } as const

  it('reads an empty credential reference as no credential', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dshell-devices-'))
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'devices.json'), JSON.stringify({
      devices: [
        { id: 'cleared', host: '10.0.0.1', user: 'root', name: '', port: 22, remoteRoot: '~', auth: 'key', credentialId: '' },
      ],
    }, null, 2), 'utf8')
    const store = new DeviceStore(() => root, new CredentialStore(() => root, new SecretVault(() => root)), new DshellDeviceRegistry())
    const devices = await store.list()
    expect(devices[0].credentialId).toBeUndefined()
    expect(devices[0].hasSecret).toBe(false)
  })

  it('derives the login method from the credential, and clears a reference only on an edit', async () => {
    const { store, credentialId } = await storeWithCredential()

    // A create must name one, so the first write is the device already attached.
    const attached = await store.save({ ...base, credentialId }, translate)
    expect(attached.credentialId).toBe(credentialId)
    expect(attached.hasSecret).toBe(true)
    // The credential is a password, so the device logs in by password even
    // though the submitted auth said key.
    expect(attached.auth).toBe('password')

    // Clearing is the EDIT form's action: the reference goes, the device stays,
    // and it falls back to whatever inline secret it holds (here: none).
    const cleared = await store.save({ ...base, id: attached.id, auth: 'key', credentialId: '' }, translate)
    expect(cleared.credentialId).toBeUndefined()
    expect(cleared.hasSecret).toBe(false)

    const back = await store.save({ ...base, id: attached.id, credentialId }, translate)
    expect(back.credentialId).toBe(credentialId)
  })

  it('refuses to create a device that names no credential at all', async () => {
    const { store } = await storeWithCredential()

    // The rule behind the empty-pick bug: a device stores a REFERENCE, so one
    // created without it has no identity to offer — the transport never reaches
    // for an ambient identity — and the only future it has is a failed test.
    const refusal = await store.save({ ...base, auth: 'key' }, translate)
      .catch((error: unknown) => error)
    expect((refusal as Error).message).toBe('error.credentialRequired')
    // Refused means not written: no row at all, not a row without a reference.
    expect((await store.list()).filter(device => device.builtin !== true)).toHaveLength(0)
  })

  it('refuses a create that names a credential the vault does not hold', async () => {
    const { store } = await storeWithCredential()

    // The same defect as naming none: a device pointed at an id nobody can
    // resolve reads as holding a key and only fails at the first connection. It
    // is refused however the id got here — an automatic pick, a stale form, a
    // script — and nothing is written.
    const refusal = await store.save({ ...base, credentialId: 'c-gone' }, translate)
      .catch((error: unknown) => error)

    expect((refusal as Error).message).toBe('error.credentialMissing')
    expect((await store.list()).filter(device => device.builtin !== true)).toHaveLength(0)
  })

  it('refuses an edit that points at a credential the vault does not hold', async () => {
    const { store, credentialId } = await storeWithCredential()
    const saved = await store.save({ ...base, credentialId }, translate)

    const refusal = await store.save({ ...base, id: saved.id, credentialId: 'c-gone' }, translate)
      .catch((error: unknown) => error)

    expect((refusal as Error).message).toBe('error.credentialMissing')
    // Refused means not written: the device still points at the credential it
    // had, not at a dangling id.
    const rows = (await store.list()).filter(device => device.builtin !== true)
    expect(rows).toHaveLength(1)
    expect(rows[0].credentialId).toBe(credentialId)
  })
})
