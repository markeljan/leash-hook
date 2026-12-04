/**
 * App shell. Pages import `Page` from here; the rest is mounted once by the root route
 * (src/router.tsx) and must not be rendered again by a page.
 */
export { AppShell } from './AppShell';
export { Footer } from './Footer';
export { NotFound } from './NotFound';
export {
  APP_NAME,
  type AppPath,
  documentTitleFor,
  MAIN_CONTENT_ID,
  NAV_ITEMS,
  type NavItem,
  NOT_FOUND_TITLE,
} from './nav';
export { Page, type PageProps } from './Page';
