import { UserRejectedRequestError } from 'viem';
import { describe, expect, test } from 'vitest';
import { ProviderNotFoundError } from 'wagmi';
import { describeWalletError, NO_BROWSER_WALLET_MESSAGE, USER_REJECTED_MESSAGE } from './errors';

describe('describeWalletError', () => {
  test("wagmi's ProviderNotFoundError becomes the legacy no-wallet message", () => {
    expect(describeWalletError(new ProviderNotFoundError())).toEqual({
      code: 'no-browser-wallet',
      message: NO_BROWSER_WALLET_MESSAGE,
    });
    // The old UI matched on the message text; keep that working for foreign errors too.
    expect(describeWalletError(new Error('Provider not found.')).code).toBe('no-browser-wallet');
  });

  test('a dismissed wallet prompt, in every shape wallets report it', () => {
    const expected = { code: 'user-rejected', message: USER_REJECTED_MESSAGE };
    expect(describeWalletError(new UserRejectedRequestError(new Error('nope')))).toEqual(expected);
    expect(describeWalletError(Object.assign(new Error('denied'), { code: 4001 }))).toEqual(
      expected,
    );
    expect(describeWalletError(new Error('User rejected the request.'))).toEqual(expected);
    // Wrapped one level down, as wagmi's switchChain does.
    const wrapped = new Error('Switch failed', {
      cause: Object.assign(new Error('x'), { code: 4001 }),
    });
    expect(describeWalletError(wrapped)).toEqual(expected);
  });

  test('anything else keeps the wallet own explanation', () => {
    expect(describeWalletError(new Error('Chain not configured.'))).toEqual({
      code: 'failed',
      message: 'Chain not configured.',
    });
    expect(describeWalletError('weird')).toEqual({ code: 'failed', message: 'weird' });
  });
});
