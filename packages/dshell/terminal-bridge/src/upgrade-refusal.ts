/**
 * The response written to a websocket upgrade this bridge refuses.
 *
 * The route that calls it lives in `index.ts`, beside the PTY it protects; the
 * response lives here because it is the only part of that refusal with a wire
 * format to get right, and a spec can then hold those bytes still without a
 * route, a session or a webserver — the same reason the locale and directory
 * routes are modules of their own rather than inline handlers.
 *
 * What the format demands is that the reason phrase be DERIVED from the status
 * code, never chosen beside it. An HTTP/1.1 status line carries both, the phrase
 * is what a reader sees in a failed-socket log, and a hand-written pair drifts:
 * answering 503 as "Forbidden" tells the reader their credentials were refused
 * when the check could not be performed at all.
 *
 * 503 is in the union for exactly that distinction: an authorization layer
 * answers it when the check behind it cannot run at all — the service that
 * would answer is unavailable — so it carries no verdict on the caller,
 * where 401 means no credentials were presented and 403 means they were
 * presented and refused. The bridge keeps all three so its refusal uses the
 * same words as the rest of dsh's deny path.
 */

/**
 * The refusals that can be handed back on an upgrade socket.
 *
 * A closed union rather than a number: the phrase table below is keyed by it, so
 * a status added here has to be given a phrase instead of borrowing the nearest
 * one.
 */
export type UpgradeRefusalStatus = 401 | 403 | 503

/** The reason phrase each refusal's status line carries, by construction. */
const REFUSAL_REASON = {
  401: 'Unauthorized',
  403: 'Forbidden',
  503: 'Service Unavailable',
} as const satisfies Record<UpgradeRefusalStatus, string>

/**
 * The socket surface a refusal uses: the response is written, then it closes.
 *
 * Named structurally rather than as a `Duplex` so the answer can be asserted
 * without a stream; every upgrade socket is one, and this is the whole of it
 * this module touches.
 */
interface RefusedSocket {
  end(chunk: string): void
}

/**
 * End one unauthenticated upgrade with dsh's status semantics.
 *
 * @param socket - the upgrade socket; it is closed, never read.
 * @param status - the refusal being sent.
 */
export function rejectUpgrade(socket: RefusedSocket, status: UpgradeRefusalStatus): void {
  const reason = REFUSAL_REASON[status]
  const body = reason.toLowerCase()
  socket.end([
    `HTTP/1.1 ${String(status)} ${reason}`,
    'Connection: close',
    'Content-Type: text/plain; charset=utf-8',
    `Content-Length: ${String(Buffer.byteLength(body))}`,
    '',
    body,
  ].join('\r\n'))
}
