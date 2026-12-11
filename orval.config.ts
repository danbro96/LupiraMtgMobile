import { defineConfig } from 'orval';
import { queryClient, resourceInvalidation } from '@danbro96/lupira-config-orval';

/**
 * Orval config for the LupiraMtgApi backend; `backend-openapi.json` is refreshed by `npm run fetch:openapi`.
 *
 * `queryClient` because the app is online-only, with no sync engine calling bare fetchers. QUERY operations (card
 * search) are read as queries. A mutation refreshes its own resource's queries (`/collections`, `/selections`); the
 * extra rules are the cross-resource effects. The mutator reads the session through the lupira-http AuthPort at call
 * time, so the settings-screen API URL override applies live.
 */
const resource = resourceInvalidation();

export default defineConfig({
  lupiraMtg: queryClient({
    input: './backend-openapi.json',
    target: './src/data/api/generated/api.ts',
    schemas: './src/data/api/generated/models',
    baseUrl: '',
    mutator: { path: './src/data/api/mutators.ts', name: 'apiFetch' },
    query: {
      mutationInvalidates: (context) => [
        ...resource(context),
        {
          onMutations: context.mutations.filter((m) => m.path.startsWith('/collections')).map((m) => m.operationName),
          invalidates: ['listMeCards'],
        },
        { onMutations: ['commitSelection'], invalidates: ['listCollections', 'listMeCards'] },
      ],
    },
    operations: {
      SearchCards: { query: { useInfinite: true, useInfiniteQueryParam: 'skip', useInfiniteQueryParamLocation: 'body' } },
    },
  }),
});
