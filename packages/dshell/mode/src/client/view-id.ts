/**
 * The View tab dshell's terminal renders through.
 *
 * The SAME id dsh's own Chat tab registers: the View registry resolves a tab by
 * id and lets one entry shadow another by priority, which is how an opted-in
 * Session renders the terminal. It is also the id a stored preference has to
 * name for dsh's restore path to keep that rendering, so it is exported rather
 * than kept local to the registration — the preference writer and the tab
 * registration must not be able to disagree.
 */
export const TERMINAL_VIEW_ID = 'chat'
