import { Link } from '@tanstack/react-router';
import { buttonClass, PageHeader } from '../ui';
import { NOT_FOUND_TITLE } from './nav';
import { Page } from './Page';

/** Shown inside the shell when the address matches no route. */
export function NotFound() {
  return (
    <Page>
      <PageHeader
        title={NOT_FOUND_TITLE}
        intro="There is nothing at this address. Go back to the overview, or pick a page from the menu above."
      />
      <div>
        <Link to="/" className={buttonClass({ variant: 'strong' })}>
          Go to Overview
        </Link>
      </div>
    </Page>
  );
}
