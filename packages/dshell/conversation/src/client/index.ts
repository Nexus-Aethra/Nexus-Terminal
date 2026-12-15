/**
 * dshell-conversation browser face — the `terminal` conversation target.
 *
 * The target is what takes a session out of dsh's centered hero phase and into
 * the docked composer: ui-conversation resolves the shell phase from active
 * targets, and its restore path falls back to `chat` whenever no preference
 * exists. Registering it unconditionally (the old shape) forced EVERY session —
 * including stock ones — into the docked layout, which is exactly the native
 * surface this package must now leave alone.
 *
 * So the target, and the steering that puts an opted-in session onto it, exist
 * only while the CURRENT session carries the terminal-mode flag. The flag lives
 * in dshell-mode's browser half and is reached by service key: a composition
 * without it simply never registers the target.
 *
 * A subsequent `selectView` from the reader (the strip's 会话 tab) takes
 * precedence through the stock path — steering only sets the default, and the
 * strip's selection is a separate per-session preference.
 *
 * Two rules the steering has to obey, both learned from the console rather than
 * from a spec:
 *
 *  - **Never steer a Session the client no longer holds.** `activate` is reached
 *    through `uiConversation.binding(id)`, which throws for an unknown Session —
 *    out of the HOST's own refresh pass, once per slot tick, because that pass
 *    walks every conversation it still tracks. The window is ordinary: a session
 *    is released while its list row is still on screen.
 *  - **Steer once, and outside that pass.** Telling the host to activate marks
 *    the view registry dirty, and the registry is what re-runs the restore pass,
 *    so a steering that ran inside it re-entered itself on every tick. It is
 *    deferred to a microtask and claimed before it is scheduled.
 *
 * Activation is memory-only for the TARGET: dsh changes what the page shows and
 * writes nothing down, so this package steers again on every load. What the
 * first screen actually renders is a per-Session View preference dsh's own
 * restore path reads, and the id it has to name is the TAB's, not the target's
 * — see {@link writeViewPreference}, which writes that id as a default, repairs
 * the target id an earlier build stored, and never writes over a View the
 * reader picked.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
// Type-only: pulls the sessions service merge (ctx.sessions).
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
// Type-only: pulls the renderer-owned slots service (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {
  ConversationViewBuilder,
  ConversationViewDefinition,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { mainSessionId, defaultViewPreference } from '@nexus-aethra/dshell-std'

export const name = '@nexus-aethra/dshell-conversation/client'

export const inject = ['uiConversation', 'sessions', 'slots'] as const

/** The Session identity the host's binding API takes. */
type SessionId = Parameters<ISessions['binding']>[0]

interface TerminalSnapshot {
  readonly rows: readonly never[]
}

class TerminalViewBuilder implements ConversationViewBuilder<never, TerminalSnapshot> {
  readonly empty: TerminalSnapshot = { rows: [] }

  replace(): TerminalSnapshot {
    return this.empty
  }

  apply(): TerminalSnapshot {
    return this.empty
  }
}

const viewDefinition: ConversationViewDefinition<never, TerminalSnapshot> = {
  target: 'terminal',
  create: () => new TerminalViewBuilder(),
  // The terminal surface IS dshell's content (design 4.1): it counts as
  // visible activity even in a blank session, so the conversation renders
  // its docked composer instead of the centered hero.
  isActive: () => true,
}

/**
 * The View id this file wrote before it knew better, and the only value it
 * treats as void.
 *
 * `terminal` is the conversation TARGET above, not a tab id, so a document
 * holding it resolves to no tab. It is listed here for exactly one purpose —
 * repairing documents an earlier build left behind — and is never a legal tab
 * id.
 */
const SUPERSEDED_VIEW_PREFERENCES: readonly string[] = [viewDefinition.target]

/**
 * The mode face this package needs: the flag, a wake-up, and the View tab the
 * terminal renders through.
 *
 * `viewId` travels here rather than being spelled here because the tab and the
 * stored preference must be one id: a preference naming anything else resolves
 * to no tab, which is exactly how the first version of this write failed.
 */
interface TerminalModeFace {
  isOn(sessionId: string): boolean
  subscribe(listener: () => void): () => void
  readonly viewId: string
}

/** dsh's per-Session conversation store key. The View preference lives inside it. */
const CONVERSATION_STORE_KEY = 'dsh.conversation'

/**
 * Record the View one opted-in Session is restored on — as a default.
 *
 * The id is dshell-mode's TAB id (`chat`, the one dsh's own Chat tab registers
 * too), not this file's `terminal` target: the restore path resolves the
 * preference against registered View ids, and a target id matched none of them.
 * The write is a read-modify-write of the document dsh keeps the reader's draft
 * in ({@link defaultViewPreference}), and it declines whenever that document
 * already names a View — steering sets a default, never a destination. It also
 * corrects a document an earlier build left holding the target id: that id is
 * superseded ({@link SUPERSEDED_VIEW_PREFERENCES}), so the write replaces it
 * with the tab's rather than leaving a value that can never resolve.
 *
 * Best effort on purpose: dsh's store instance owns this document and rewrites
 * it whole on every change, and no service exposes that instance's write path,
 * so dsh itself can replace the value. Losing it costs nothing user-visible —
 * the registration that made the write worth making is also what resolves
 * dsh's fallback to this same tab — while overriding the reader's choice would
 * cost their choice, so that is the one thing this function will not do.
 *
 * @param sessionId - the Session whose preference moves.
 * @param view - the registered View id the terminal renders through.
 */
function writeViewPreference(sessionId: SessionId, view: string): void {
  if (typeof localStorage === 'undefined') return
  const key = `${CONVERSATION_STORE_KEY}.${String(sessionId)}`
  try {
    const next = defaultViewPreference(localStorage.getItem(key), view, SUPERSEDED_VIEW_PREFERENCES)
    if (next !== undefined) localStorage.setItem(key, next)
  } catch {
    // Storage refused, full, or disabled: the in-page activation still stands.
  }
}

/** Register the `terminal` target and its steering only for opted-in sessions. */
export function apply(ctx: Context): void {
  // Cast through unknown: the 'sessions' key collides across faces in one
  // tsc program (host SessionStore vs client ISessions); see terminal-bridge.
  const sessions = ctx.get('sessions') as unknown as ISessions

  let modes: TerminalModeFace | undefined
  let resync: (() => void) | undefined
  // Reached by service key with a structural cast, exactly as this bundle reads
  // the SSH and buffer seats: a composition without dshell-mode simply never
  // registers the target instead of failing to load.
  const modeHost = ctx as unknown as {
    inject(keys: readonly string[], callback: (scope: { dshellTerminalMode: TerminalModeFace }) => void): unknown
  }
  modeHost.inject(['dshellTerminalMode'], (scope) => {
    modes = scope.dshellTerminalMode
    resync?.()
  })

  ctx.effect(() => {
    /** Disposer of the registration in force, if any. */
    let registered: (() => void) | undefined
    /** Whether the current Session wants the target, which is what the registry follows. */
    let wants = false
    /** The Session steering is for; undefined while no Session wants the target. */
    let held: SessionId | undefined
    /** The Session this package has already steered onto the target. */
    let steered: SessionId | undefined

    /** Drop the registration and everything remembered about it. */
    const release = (): void => {
      registered?.()
      registered = undefined
      wants = false
      held = undefined
      steered = undefined
    }

    /**
     * Put one Session on the terminal target and write the choice down.
     *
     * Called from a microtask, so the host's restore pass has already
     * finished. The Session is re-checked first: it may have been released in
     * between, and `binding` throws for one the client no longer holds.
     *
     * @param sessionId - the Session the scheduling `sync` claimed.
     */
    const steer = (sessionId: SessionId): void => {
      if (held !== sessionId) return
      if (sessions.binding(sessionId) === undefined) {
        steered = undefined
        return
      }
      try {
        ctx.uiConversation.binding(sessionId).activate(viewDefinition.target)
      } catch {
        // The Session's scope is not materialized yet: give the claim back so
        // the next session-list or view-slot change tries again.
        steered = undefined
        return
      }
      // The TAB id, not this file's target: the restore path matches
      // registered View ids, and the mode face publishes the one its terminal
      // tab is registered under.
      const tab = modes?.viewId
      if (tab !== undefined && tab !== '') writeViewPreference(sessionId, tab)
    }

    /** Follow the flag: register on a transition, steer an unsteered session. */
    const sync = (): void => {
      const current = mainSessionId(Object.values(sessions.list.getSnapshot().byId))
      const wanted = current !== undefined && modes?.isOn(String(current)) === true
        ? current
        : undefined
      // The registry follows the ANSWER, not the Session, and it changes only
      // when the current Session is KNOWN and does not want the target.
      //
      // Both halves of that rule are load-bearing. The ANSWER rather than the
      // Session: switching between two opted-in Sessions must not touch the
      // registry at all, because the host re-runs its restore pass over every
      // conversation it still tracks on each registry change, and a switch
      // releases the Session it was showing — the pass would then ask for the
      // binding of a Session that no longer exists, which is the throw this
      // shape exists to stay out of. KNOWN, because a switch also passes
      // through a moment with NO current Session (the host releases the one on
      // screen before it mounts the next), and reading that moment as "a stock
      // Session" would unregister and re-register inside exactly that window.
      const wantsTarget = wanted !== undefined
      const knownStock = current !== undefined && !wantsTarget
      if (wantsTarget && !wants) {
        wants = true
        registered = ctx.uiConversation.views.register(viewDefinition)
      } else if (knownStock && wants) {
        wants = false
        registered?.()
        registered = undefined
        steered = undefined
      }
      held = wanted
      if (wanted === undefined || wanted === steered) return
      // Claim before scheduling: a registration or a list change that lands in
      // between must not schedule a second steering.
      steered = wanted
      queueMicrotask(() => { steer(wanted) })
    }

    resync = sync
    const disposeList = sessions.list.subscribe(sync)
    // The host re-runs its restore pass whenever a View registers or unregisters,
    // which is exactly when an unsteered Session is worth steering. The `steered`
    // claim keeps that from becoming the loop it once was.
    const disposeViews = ctx.slots.subscribe('conversation.view', sync)
    const disposeModes = modes?.subscribe(sync)
    sync()
    return () => {
      resync = undefined
      disposeList()
      disposeViews()
      disposeModes?.()
      release()
    }
  }, 'dshell-conversation: terminal target for opted-in sessions')
}
