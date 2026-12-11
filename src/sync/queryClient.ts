import { MutationObserver, QueryClient, type MutationObserverOptions } from '@tanstack/react-query';
import { connectOnlineManager } from '@danbro96/lupira-expo-query/online';
import { retryTransient } from '@danbro96/lupira-expo-query/onlineQuery';

connectOnlineManager();

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      gcTime: 5 * 60_000,
      networkMode: 'online',
      retry: retryTransient,
      refetchOnWindowFocus: false,
    },
  },
});

/** Runs generated mutation options outside React, so their configured invalidation applies as in a hook. */
export function runMutation<TData, TError, TVariables, TContext>(
  options: MutationObserverOptions<TData, TError, TVariables, TContext>,
  variables: TVariables,
): Promise<TData> {
  return new MutationObserver(queryClient, options).mutate(variables);
}
