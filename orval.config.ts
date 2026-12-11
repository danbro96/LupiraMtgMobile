import { defineConfig } from 'orval';

/**
 * Orval config for the LupiraMtgApi backend; `backend-openapi.json` is refreshed by `npm run fetch:openapi`.
 *
 * `tags-split`: per-tag files give cleaner imports and tighter diffs. `client: 'react-query'` because the app is
 * online-only, with no sync engine calling bare fetchers. QUERY operations (card search) are read as queries. `shouldSplitQueryKey` makes keys path segments, so a list
 * key prefix-matches its details; `mutationInvalidates` is the app's only cache invalidation. The mutator reads the
 * session through the lupira-http AuthPort at call time, so the settings-screen API URL override applies live.
 *
 * No `includeHttpResponseReturnType`: the mutator throws on non-2xx, so the status union is always the success branch.
 */
export default defineConfig({
  lupiraMtg: {
    input: { target: './backend-openapi.json' },
    output: {
      mode: 'tags-split',
      target: './src/data/api/generated/api.ts',
      schemas: './src/data/api/generated/models',
      client: 'react-query',
      httpClient: 'fetch',
      baseUrl: '',
      override: {
        mutator: { path: './src/data/api/mutators.ts', name: 'apiFetch' },
        fetch: { includeHttpResponseReturnType: false },
        query: {
          signal: true,
          shouldSplitQueryKey: true,
          isQuery: (_operation, verb) => verb === 'query',
          mutationInvalidates: [
            {
              onMutations: [
                'createCollection',
                'updateCollection',
                'deleteCollection',
                'createCollectionCard',
                'deleteCollectionCard',
                'moveCard',
                'bulkAddCards',
                'bulkRemoveCards',
                'bulkMoveCards',
              ],
              invalidates: ['listCollections', 'listMeCards'],
            },
            { onMutations: ['createSelectionCard', 'deleteSelectionCard'], invalidates: ['getSelection'] },
            { onMutations: ['commitSelection'], invalidates: ['getSelection', 'listCollections', 'listMeCards'] },
          ],
        },
        operations: {
          SearchCards: { query: { useInfinite: true, useInfiniteQueryParam: 'skip', useInfiniteQueryParamLocation: 'body' } },
        },
      },
      clean: true,
    },
  },
});
