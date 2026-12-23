// /api/inbox/photo：传照片（家里）、看照片（我）。规矩都在 ../../_lib/inbox.js
import { getStore } from '../../_lib/pages-blob.cjs';
import { makeInbox } from '../../_lib/inbox.js';

export const onRequest = ({ request, env }) => makeInbox({ store: () => getStore({ name: 'inbox', consistency: 'strong' }), env }).photo(request);
