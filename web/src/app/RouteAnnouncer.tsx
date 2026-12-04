import { rootRouteId, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { documentTitleFor, NOT_FOUND_TITLE } from './nav';

/**
 * Keeps `document.title` in step with the route and tells screen readers which page a navigation
 * landed on. A route names itself with `staticData: { title }` (see src/router.tsx). When nothing
 * matches, the deepest match is the root route itself: that is the not-found page.
 */
export function RouteAnnouncer() {
  const routeId = useRouterState({ select: (state) => state.matches.at(-1)?.routeId });
  const routeTitle = useRouterState({ select: (state) => state.matches.at(-1)?.staticData.title });
  const pathname = useRouterState({ select: (state) => state.resolvedLocation?.pathname });

  const pageTitle = routeId === rootRouteId ? NOT_FOUND_TITLE : routeTitle;
  const documentTitle = documentTitleFor(pageTitle, routeId === '/');

  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  // Nothing is announced for the page the visit started on: the browser reads its title itself.
  const [message, setMessage] = useState('');
  const announcedPath = useRef(pathname);
  useEffect(() => {
    if (pathname === undefined || announcedPath.current === pathname) return;
    const firstLoad = announcedPath.current === undefined;
    announcedPath.current = pathname;
    if (!firstLoad && pageTitle) setMessage(pageTitle);
  }, [pathname, pageTitle]);

  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  );
}
