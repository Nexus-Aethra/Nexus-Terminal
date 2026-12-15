/**
 * The upstream SEAMS dshell depends on, asserted as shape and behaviour rather
 * than as names.
 *
 * `upstream-surface.spec.ts` answers "does this identifier still exist". That
 * gate went green through 0.3.0-rc.1 while the PTY was dead: nothing had been
 * renamed — the webserver had grown an `auth` field and moved authorization to
 * itself, and dshell's own `connection.admit(req)` call inside the upgrade
 * handler threw on a sub-service its fiber did not inject. A name-level check
 * cannot see that. This file checks the few upstream behaviours dshell now
 * READS rather than merely names:
 *
 *  - the webserver authorizes an upgrade route before dispatch, honours a
 *    `required` default, writes 401/403/503 with `Cache-Control: no-store`, and
 *    hands the admitted Peer to the handler (the whole basis of dshell's route:
 *    it does not verify anything itself any more);
 *  - Connection registers the `webserver/authorize` decider that makes
 *    `required` answerable at all — without it the same route fails closed with
 *    503;
 *  - the conversation restore path still re-activates a View for every tracked
 *    Session on each View-list change, with a Chat fallback. dshell does not
 *    depend on that path being unguarded, but its override of a non-stock View
 *    does depend on knowing it is there: if upstream ever hardens it, the
 *    comment in dshell-conversation's client face must be revisited, and this
 *    assertion is what makes that a red light instead of a silent shift.
 *
 * Every check is a claim about text, so each one is proven to bite: the red
 * cases below edit a copy of the REAL checkout in memory — the checkout itself
 * is never touched — and require the named gap to appear.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DSH_ROOT = join(REPO_ROOT, 'dsh')

/** The files these claims read, relative to the dsh checkout root. */
const SEAM_FILES = {
  /** `WebUpgradeRoute`, `authPolicy`, and the upgrade dispatch. */
  webServer: 'packages/host/webserver/src/index.ts',
  /** The `webserver/authorize` decider Connection registers. */
  connectionHost: 'packages/client/connection/src/rpc-host.ts',
  /** The Chat fallback dshell's restore-path claim reads. */
  viewSelection: 'packages/client/ui-conversation/src/client/view-selection.ts',
  /** `refreshViews` re-activating every tracked binding. */
  conversationApply: 'packages/client/ui-conversation/src/client/apply.ts',
  /** The `sessions.binding` gate behind `uiConversation.binding`. */
  conversationAssembly: 'packages/client/ui-conversation/src/client/conversation/assembly.ts',
} as const

/** Reads one dsh source file, with optional in-memory edits for the red lights. */
type Reader = (path: string) => string

function reader(edits: Partial<Record<string, (text: string) => string>> = {}): Reader {
  return (path: string): string => {
    const text = readFileSync(join(DSH_ROOT, path), 'utf8')
    const edit = edits[path]
    return edit === undefined ? text : edit(text)
  }
}

/** Drop every line that carries `needle`. */
function dropLine(needle: string) {
  return (text: string): string => text.split('\n').filter(line => !line.includes(needle)).join('\n')
}

/** Replace one exact occurrence, asserting it existed so a rename cannot pass silently. */
function replaceOnce(needle: string, replacement: string) {
  return (text: string): string => {
    if (!text.includes(needle)) throw new Error(`fixture drifted: ${needle} not found`)
    return text.replace(needle, replacement)
  }
}

/**
 * The behaviours dshell's PTY upgrade route and View override read upstream.
 * @param read - source reader over the checkout.
 * @returns one identifier per missing or changed behaviour, empty when all hold.
 */
function seamGaps(read: Reader): string[] {
  const gaps: string[] = []
  const webServer = read(SEAM_FILES.webServer)

  // The handler is handed the admitted Peer; dshell's route takes it as the
  // proof of authorization and refuses to open a PTY without one.
  if (!/handler: \(req: IncomingMessage, socket: Duplex, head: Buffer, peer\?: PeerScope\)/.test(webServer)) {
    gaps.push('upgrade-handler-peer')
  }
  // `required` is the default, which is why dshell's route declares no `auth`.
  if (!/auth \?\? 'required'/.test(webServer)) gaps.push('upgrade-auth-default-required')

  // A refusal must be answerable by the webserver itself, because dshell no
  // longer writes that response: the status line, reason phrase and code all
  // come from this map.
  for (const [status, reason] of [['401', 'Unauthorized'], ['403', 'Forbidden'], ['503', 'Service Unavailable']] as const) {
    if (!webServer.includes(`${status}: '${reason}'`)) gaps.push(`upgrade-deny-${status}`)
  }

  // The deny block: cached refusals would leave a browser retrying a stale
  // answer, and dispatch before the deny check would hand a refused socket to
  // the handler.
  //
  // Both readings are SCOPED TO THE UPGRADE LISTENER. The HTTP request handler
  // above it carries a deny branch of the same shape (`admission.kind ===
  // 'deny'` followed by `Cache-Control: no-store`), so anchoring on the file's
  // first occurrence read that branch and then sliced forward PAST the upgrade
  // dispatch: the block contained the HTTP refusal's no-store, and the two
  // upgrade claims were green whether or not the upgrade branch had either. A
  // test that proves the wrong branch safe is worse than no test — it reports
  // the seam as inspected.
  const upgradeAt = webServer.indexOf("this.server.on('upgrade'")
  if (upgradeAt < 0) gaps.push('upgrade-listener')
  const denyAt = upgradeAt < 0 ? -1 : webServer.indexOf("admission.kind === 'deny'", upgradeAt)
  const dispatchAt = upgradeAt < 0 ? -1 : webServer.indexOf('route.handler(req, socket, head, admission.peer)', upgradeAt)
  if (denyAt < 0) gaps.push('upgrade-deny-branch')
  if (dispatchAt < 0) gaps.push('upgrade-dispatch-call')
  if (denyAt >= 0 && dispatchAt >= 0) {
    if (denyAt > dispatchAt) gaps.push('upgrade-deny-before-dispatch')
    const block = webServer.slice(denyAt, dispatchAt)
    if (!block.includes('Cache-Control: no-store')) gaps.push('upgrade-deny-no-store')
  }

  // `required` is only answerable while something decides the event; with no
  // decider the webserver fails closed with 503 and dshell's handler never runs.
  if (!read(SEAM_FILES.connectionHost).includes("on('webserver/authorize'")) {
    gaps.push('authorize-decider')
  }

  const viewSelection = read(SEAM_FILES.viewSelection)
  if (!/DEFAULT_VIEW_ID = 'chat'/.test(viewSelection)) gaps.push('conversation-chat-fallback')
  const conversationApply = read(SEAM_FILES.conversationApply)
  if (!conversationApply.includes('for (const binding of bindings) restoreView(binding.sessionId)')) {
    gaps.push('conversation-restore-loop')
  }
  if (!read(SEAM_FILES.conversationAssembly).includes('this.sessions.binding(source)')) {
    gaps.push('conversation-binding-gate')
  }

  return gaps
}

describe('the upstream seam dshell reads holds', () => {
  it('is green on the untouched checkout', () => {
    expect(seamGaps(reader())).toEqual([])
  })

  it('goes red when the upgrade handler stops receiving the Peer', () => {
    const gaps = seamGaps(reader({
      [SEAM_FILES.webServer]: replaceOnce(
        'handler: (req: IncomingMessage, socket: Duplex, head: Buffer, peer?: PeerScope)',
        'handler: (req: IncomingMessage, socket: Duplex, head: Buffer)',
      ),
    }))
    expect(gaps).toContain('upgrade-handler-peer')
  })

  it('goes red when the auth default stops being required', () => {
    const gaps = seamGaps(reader({
      [SEAM_FILES.webServer]: replaceOnce("auth ?? 'required'", "auth ?? 'anonymous'"),
    }))
    expect(gaps).toContain('upgrade-auth-default-required')
  })

  it('goes red when a deny status disappears', () => {
    const gaps = seamGaps(reader({
      [SEAM_FILES.webServer]: replaceOnce("503: 'Service Unavailable'", "503: 'Unavailable'"),
    }))
    expect(gaps).toContain('upgrade-deny-503')
  })

  it('goes red when a denied UPGRADE stops being uncacheable', () => {
    // Only the upgrade branch is edited: the HTTP refusal keeps its own
    // `Cache-Control: no-store` line, so a green result here would mean the
    // assertion had been reading the HTTP branch again.
    const gaps = seamGaps(reader({
      [SEAM_FILES.webServer]: replaceOnce(
        '\\r\\nCache-Control: no-store\\r\\n',
        '\\r\\n',
      ),
    }))
    expect(gaps).toContain('upgrade-deny-no-store')
  })

  it('goes red when the upgrade dispatches before it checks the refusal', () => {
    // A handler reachable before the deny check is a refused socket handed to
    // the PTY route anyway. The inserted call sits INSIDE the upgrade listener,
    // above its deny branch — the HTTP handler is untouched.
    const gaps = seamGaps(reader({
      [SEAM_FILES.webServer]: replaceOnce(
        "          if (admission.kind === 'deny') {",
        "          void route.handler(req, socket, head, admission.peer)\n          if (admission.kind === 'deny') {",
      ),
    }))
    expect(gaps).toContain('upgrade-deny-before-dispatch')
  })

  it('goes red when nothing decides webserver/authorize', () => {
    const gaps = seamGaps(reader({
      [SEAM_FILES.connectionHost]: dropLine("on('webserver/authorize'"),
    }))
    expect(gaps).toContain('authorize-decider')
  })

  it('goes red when the conversation restore path changes shape', () => {
    const gaps = seamGaps(reader({
      [SEAM_FILES.viewSelection]: dropLine("DEFAULT_VIEW_ID = 'chat'"),
      [SEAM_FILES.conversationApply]: dropLine('restoreView(binding.sessionId)'),
      [SEAM_FILES.conversationAssembly]: dropLine('this.sessions.binding(source)'),
    }))
    expect(gaps).toEqual([
      'conversation-chat-fallback',
      'conversation-restore-loop',
      'conversation-binding-gate',
    ])
  })
})
