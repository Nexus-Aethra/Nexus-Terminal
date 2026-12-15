/**
 * The View one Session is restored on, as dsh stores it — and the boundary of
 * what dshell may write there.
 *
 * dsh's restore path reads a per-Session preference out of its conversation
 * store document (`dsh.conversation.<sessionId>`, one json object that also
 * carries the reader's unsent draft and any pending `viewRequest`) and matches
 * it against the REGISTERED View ids only, falling back to Chat when nothing
 * matches.
 *
 * Three consequences shape this rule, all three tracing back to the shape it
 * had first:
 *
 *  - The value must be a registered View id. dshell-mode's terminal View is a
 *    tab registered under the stock Chat id, so the id worth preferring is that
 *    tab's (`chat`) — not the conversation TARGET it also registers
 *    (`terminal`), which matches no tab and therefore resolved to nothing at
 *    all. The value written was a category error that happened to look like a
 *    preference in the console.
 *  - The preference is a DEFAULT, never a destination. A document that already
 *    names a View the reader picked is left untouched, so steering an opted-in
 *    Session cannot quietly replace that choice (the trajectory tab, for one)
 *    with dshell's own.
 *  - A value this layer itself wrote is repairable, but only the value the
 *    caller names. The first form of this write stored the target id
 *    (`terminal`); documents from then still hold it, and it can never resolve
 *    to a tab, so a caller that knows what it wrote passes those ids as
 *    `superseded` and they are replaced. Only those ids are touched — the
 *    document's other members (the draft, a pending `viewRequest`, anything a
 *    later dsh adds) are carried over untouched, and a View the reader picked
 *    is never on the list, so the default still cannot replace their choice.
 *    That knowledge cannot live here: this module cannot tell a stale id from
 *    a View another surface registered.
 *
 * The write is best effort for a separate reason. dsh's store instance owns the
 * document and rewrites it WHOLE on every change, and that instance is bound to
 * a slot this layer cannot reach — there is no service that writes a View
 * preference. A default lost with the instance costs nothing user-visible: the
 * same registration that made the write worth making is also what resolves the
 * fallback to the terminal tab. A value that OVERRODE the reader would cost
 * their choice, which is exactly why it is never written.
 *
 * This module answers with the TEXT to store rather than storing it, for the
 * same reason the rest of this layer exists: the rule is dsh's spelling, the
 * medium (localStorage, in the browser half) is the caller's, and a spec can
 * state the document shape without a DOM.
 */

/**
 * The text to write so one Session prefers `view`, or undefined when the
 * document needs no write.
 *
 * An absent, unreadable or non-object document is treated as NO document: the
 * preference is then the only thing the key carries, which is the honest
 * outcome for a Session dsh has not written yet. Every member an object DOES
 * carry is preserved, including members this layer has never heard of — a later
 * dsh version adding a field must not lose it to our next write.
 *
 * A View whose id appears in `superseded` is treated exactly like no View: the
 * caller wrote it before it knew the id resolved to no tab, so keeping it would
 * leave the Session on dsh's fallback forever. Only the ids named there are
 * rewritten — a View the reader picked is never on the list, and this module
 * has no way to judge an id it was not told about.
 *
 * @param stored - the key's current text, as read from the browser store.
 * @param view - the registered View id to prefer.
 * @param superseded - View ids the caller has written before and no longer
 *   considers a preference; omitted, no document value is ever replaced.
 * @returns the text to write back under the same key; undefined when the
 *   document already answers or names a View of its own.
 */
export function defaultViewPreference(
  stored: string | null | undefined,
  view: string,
  superseded: readonly string[] = [],
): string | undefined {
  let parsed: unknown
  try {
    parsed = stored === null || stored === undefined || stored === '' ? undefined : JSON.parse(stored) as unknown
  } catch {
    // Not JSON at all: there is no document in there to preserve.
    parsed = undefined
  }
  const held = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : {}
  const preferred = typeof held.view === 'string' && held.view !== '' ? held.view : undefined
  // One answer per document, in two steps: the View it already names is our
  // own (nothing to write, and a second identical write would churn the key),
  // or it is one the caller has not voided and therefore the reader's. Only a
  // document naming none, or naming a superseded id, receives the default.
  if (preferred === view) return undefined
  if (preferred !== undefined && !superseded.includes(preferred)) return undefined
  // Spread first, preference last: an object that already carries members keeps
  // their order, a document without a View gets the field appended, and a
  // superseded value is replaced where it stands.
  return JSON.stringify({ ...held, view })
}
