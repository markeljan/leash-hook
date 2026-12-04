import { type ErrorComponentProps, useRouter } from '@tanstack/react-router';
import { Button, Notice, PageHeader } from '../ui';
import { Page } from './Page';

/**
 * Shown inside the shell when a page fails to load or throws while rendering (for example its
 * code could not be downloaded). The header and navigation stay usable.
 */
export function RouteError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  const retry = () => {
    reset();
    void router.invalidate();
  };
  return (
    <Page>
      <PageHeader title="This page did not load" />
      <Notice
        tone="error"
        title="Something went wrong while opening this page."
        actions={
          <Button variant="plain" size="sm" onClick={retry}>
            Try again
          </Button>
        }
      >
        Nothing was sent from your wallet. Try again, or reload the page.
      </Notice>
    </Page>
  );
}
