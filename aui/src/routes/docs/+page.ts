import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
  if (url.searchParams.get('group') === 'agent') redirect(307, '/docs?group=tasks');
};
