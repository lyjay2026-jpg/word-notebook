// /api/inbox：收集箱的列表、提交、改进度、删除。规矩都在 ../../_lib/inbox.js
import { getStore } from '../../_lib/pages-blob.cjs';
import { makeInbox } from '../../_lib/inbox.js';

export const onRequest = ({ request, env }) => makeInbox({ store: () => getStore({ name: 'inbox', consistency: 'strong' }), env }).items(request);
