import type { PageServerLoad } from './$types';

// The local bridge sets these headers on loopback requests. Demo links always stay offline.
export const load: PageServerLoad = ({ request, url }) => ({
  liveModel: url.searchParams.has('demo') ? null : request.headers.get('x-aui-live-model'),
  textFirst: request.headers.get('x-aui-text-first') === '1',
  liveProvider: 'Responses'
});
