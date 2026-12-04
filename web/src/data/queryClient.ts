import { QueryClient } from '@tanstack/react-query';

/**
 * The app's one react-query client, with the same options as the old entry: nothing refetches
 * on window focus; everything else is the library default.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * "Refresh everything": marks every query stale and refetches the ones on screen; the others
 * refetch when a screen next uses them. This replaces the old `refreshNonce`: the query keys
 * stay the same, so what is on screen stays there while the new data loads.
 * Resolves when the refetches of the queries on screen have finished.
 */
export function refreshAll(): Promise<void> {
  return queryClient.invalidateQueries();
}
