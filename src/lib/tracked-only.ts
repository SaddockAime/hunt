/**
 * What the tracker is about: the applications, not a set of documents made on
 * the Documents screen for a kind of role (`documentsOnly`). Spread it into
 * the `where` of every list, count or total over applications, so a set never
 * shows on the board, the dashboard, the calendar, reminders, search, the
 * connector or the tracker's PDFs. `src/lib/tracked-only.test.ts` fails when a
 * query over applications neither uses it nor is listed there with a reason.
 */
export const TRACKED = { documentsOnly: false } as const;
