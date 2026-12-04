import { LoadingState, Skeleton } from '../ui';
import { Page } from './Page';

/** Shown inside the shell while a page's code is still downloading (slow connections only). */
export function RoutePending() {
  return (
    <Page footer={false}>
      <LoadingState label="Loading the page…" labelHidden className="flex flex-col gap-4">
        <Skeleton shape="panel" />
        <Skeleton width={70} />
        <Skeleton width={45} />
      </LoadingState>
    </Page>
  );
}
