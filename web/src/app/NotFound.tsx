import { Link } from '@tanstack/react-router';
import { buttonClass, PageHeader } from '../ui';
import { NOT_FOUND_TITLE } from './nav';
import { Page } from './Page';

/** Shown inside the shell when the address matches no route. */
export function NotFound() {
  return (
    <Page>
      <PageHeader title={NOT_FOUND_TITLE} intro="Nothing at this address." />
      <div>
        <Link to="/" className={buttonClass({ variant: 'strong' })}>
          Go to Overview
        </Link>
      </div>
    </Page>
  );
}
