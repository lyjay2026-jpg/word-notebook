// /api/inbox/photo：传照片（不用口令）、看照片（要 ADMIN_KEY）。规矩都在 ../../_lib/inbox.js
import { getStore } from '../../_lib/pages-blob.cjs';
import { makeInbox } from '../../_lib/inbox.js';

export const onRequest = ({ request, env, clientIp }) => makeInbox({ store: () => getStore({ name: 'inbox', consistency: 'strong' }), env }).photo(request, clientIp);
