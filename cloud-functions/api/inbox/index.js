// /api/inbox：收集箱的提交、按编号取自己交的；全部列表、改进度、删除要 ADMIN_KEY。规矩都在 ../../_lib/inbox.js
import { getStore } from '../../_lib/pages-blob.cjs';
import { makeInbox } from '../../_lib/inbox.js';

export const onRequest = ({ request, env, clientIp }) => makeInbox({ store: () => getStore({ name: 'inbox', consistency: 'strong' }), env }).items(request, clientIp);
