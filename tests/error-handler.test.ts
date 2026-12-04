import {
  describe,
  it,
  expect,
  vi,
  afterEach
} from 'vitest';

import {
  withRetry,
  withTimeout,
  ReviewError,
  ErrorCodes
} from '../src/utils/error-handler.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('withRetry', () => {
  it('returns immediately when the operation succeeds', async () => {
    const fn = vi.fn().mockResolvedValue('success');

    await expect(withRetry(fn, 3, 0)).resolves.toBe('success');

    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries a failed operation until it succeeds', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValue('recovered');

    await expect(withRetry(fn, 3, 0)).resolves.toBe('recovered');

    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('throws RETRY_EXHAUSTED when all attempts fail', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('Unavailable'));

    await expect(withRetry(fn, 2, 0)).rejects.toMatchObject({
      code: ErrorCodes.RETRY_EXHAUSTED
    });

    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('rejects invalid retry configuration', async () => {
    await expect(
      withRetry(async () => 'ok', -1)
    ).rejects.toMatchObject({
      code: ErrorCodes.INVALID_CONFIG
    });
  });
});

describe('withTimeout', () => {
  it('returns the result when the operation completes in time', async () => {
    await expect(
      withTimeout(async () => 'completed', 1000)
    ).resolves.toBe('completed');
  });

  it('throws AGENT_TIMEOUT when the operation takes too long', async () => {
    vi.useFakeTimers();

    const operation = withTimeout(
      () => new Promise<string>(() => {}),
      1000
    );

    const assertion = expect(operation).rejects.toMatchObject({
      code: ErrorCodes.AGENT_TIMEOUT,
      metadata: { timeoutMs: 1000 }
    });

    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('rejects invalid timeout configuration', async () => {
    await expect(
      withTimeout(async () => 'ok', 0)
    ).rejects.toBeInstanceOf(ReviewError);
  });
});