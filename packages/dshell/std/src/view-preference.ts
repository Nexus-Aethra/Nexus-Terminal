/**
 * Which View one Session is set to open on, as dsh stores it.
 *
 * dsh activates a View in memory: `uiConversation.binding(id).activate(view)`
 * changes what this page shows and writes nothing down. What its own restore
 * path reads on the next load is a per-Session preference inside the
 * conversation store — `dsh.conversation.<sessionId>`, ONE json object — and a
 * surface that only ever activates therefore has to re-activate on every load,
 * because dsh has no idea it was ever asked.
 *
 * Writing that preference is a READ-MODIFY-WRITE, and the read is the part that
 * matters: the same object carries the reader's unsent draft and any pending
 * `viewRequest`. `JSON.stringify({ view })` over the top of that key is not a
 * smaller version of this write — it is a silent deletion of everything else the
 * reader had in the Session, and the draft is the one they would notice.
 *
 * This module answers with the TEXT to store rather than storing it, for the
 * same reason the rest of this layer exists: the rule is dsh's spelling, the
 * medium (localStorage, in the browser half) is the caller's, and a spec can
 * state the document shape without a DOM.
 *
 * The reading direction is one-way. dsh reads this key itself, with its own
 * fallback (`chat` when the preferred View is not registered), so a preference
 * that outlives its View is stale rather than fatal — which is why nothing here
 * deletes one.
 */

/**
 * Merge a preferred View into one Session's stored conversation document.
 *
 * An absent, unreadable or non-object document is treated as NO document: the
 * preference is then the only thing the key carries, which is the honest
 * outcome for a Session dsh has not written yet. Every member an object DOES
 * carry is preserved, including members this layer has never heard of — a
 * future dsh version adding a field would otherwise lose it on our next write.
 *
 * @param stored - the key's current text, as read from the browser store.
 * @param view - the View id to prefer.
 * @returns the text to write back under the same key.
 */
export function mergeViewPreference(stored: string | null | undefined, view: string): string {
  let parsed: unknown
  try {
    parsed = stored === null || stored === undefined ? undefined : JSON.parse(stored) as unknown
  } catch {
    // Not JSON at all: there is no document in there to preserve.
    parsed = undefined
  }
  const held = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : {}
  // Spread first, preference last: an object that already names a View keeps
  // its key order (so a rewrite of the same choice is byte-identical), and a
  // document without one gets the field appended.
  return JSON.stringify({ ...held, view })
}
