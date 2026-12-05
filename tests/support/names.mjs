// The one place this checkout's tests read the names they spell: the
// wisent-names.json the authority's name sync writes at the checkout's root,
// read when a test runs, so a rename reaches every test with no edit.
import { readFileSync } from 'node:fs';

const record = JSON.parse(readFileSync(new URL('../../wisent-names.json', import.meta.url), 'utf8'));

/** The names of the product under test (`own`). */
export const own = Object.freeze({ ...record.own });
/** The names of the catalog's authority (`authority`). */
export const authority = Object.freeze({ ...record.authority });
