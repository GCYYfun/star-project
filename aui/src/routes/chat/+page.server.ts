import type { PageServerLoad } from './$types';

// Only the opt-in loopback host adds this header. Demo links always stay offline.
export const load: PageServerLoad = ({ request, url }) => ({
  liveModel: url.searchParams.has('demo') ? null : request.headers.get('x-aui-live-model'),
  liveProvider: request.headers.get('x-aui-live-provider') === 'responses' ? 'Responses' : 'Codex'
});
