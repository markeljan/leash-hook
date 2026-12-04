import { Notice } from '../ui';
import { useWallet } from '../wallet';

/**
 * A failed connect or wallet network switch, in plain words, under the header on every page
 * (the old header's wallet banner). Dismissing it clears the error; so do a successful connect
 * and choosing another network. Pages must not show `wallet.error` again.
 */
export function WalletNotice() {
  const wallet = useWallet();
  if (!wallet.error) return null;
  const cancelled = wallet.errorCode === 'user-rejected';
  return (
    <div className="mx-auto w-full max-w-page px-4 pt-4 sm:px-6">
      <Notice
        tone={cancelled ? 'info' : 'error'}
        announce={cancelled ? 'polite' : 'assertive'}
        title={wallet.error}
        onDismiss={wallet.clearError}
        dismissLabel="Dismiss wallet notice"
      />
    </div>
  );
}
