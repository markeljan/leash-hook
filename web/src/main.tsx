import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { Analytics } from '@vercel/analytics/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { queryClient } from './data';
import { NetworkProvider } from './hooks/useNetwork';
import { router } from './router';
import { WalletBridge } from './wallet';
import './index.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root mount element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    {/* A sibling of the app, never a wrapper: the wallet service may be slow, stay not-ready or
        fail, and none of that may hold the page back. It renders nothing. No WagmiProvider. */}
    <WalletBridge />
    <Analytics />
    <QueryClientProvider client={queryClient}>
      <NetworkProvider>
        {/* The root route renders the shell (src/app/AppShell.tsx), toasts included. */}
        <RouterProvider router={router} />
      </NetworkProvider>
    </QueryClientProvider>
  </StrictMode>,
);
