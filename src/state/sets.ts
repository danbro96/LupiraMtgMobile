import { useQuery } from '@tanstack/react-query';
import { getListSetsQueryKey, listSets } from '../data/api/generated/sets/sets';
import type { SetDto } from '../data/api/generated/models';

const SET_PAGE = 200;

/** Every set, once per session: `/sets` has no name filter, and the whole list is ~1k small rows. */
export function useAllSets() {
  return useQuery({
    queryKey: [...getListSetsQueryKey(), 'all'],
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const all: SetDto[] = [];
      while (true) {
        const page = await listSets({ sort: 'releasedAt', order: 'desc', take: SET_PAGE, skip: all.length }, { signal });
        all.push(...page.results);
        if (!page.results.length || all.length >= page.total) return all;
      }
    },
  });
}
