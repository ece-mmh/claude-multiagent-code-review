import { describe, it, expect } from 'vitest';
import { RateLimiter } from '../src/utils/rate-limiter.js';

describe('RateLimiter', () => {

  it('should acquire and release a request slot', async () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 2,
      maxTokensPerMinute: 2000,
      maxConcurrent: 1
    });

    expect(limiter.getStatus().activeRequests).toBe(0);

    await limiter.acquire(1000);

    const afterAcquire = limiter.getStatus();

    expect(afterAcquire.activeRequests).toBe(1);
    expect(afterAcquire.requestsInWindow).toBe(1);
    expect(afterAcquire.tokensInWindow).toBe(1000);
    expect(afterAcquire.availableTokens).toBe(1000);

    limiter.release();

    const afterRelease = limiter.getStatus();

    expect(afterRelease.activeRequests).toBe(0);
    expect(afterRelease.requestsInWindow).toBe(1);
    expect(afterRelease.tokensInWindow).toBe(1000);
  });

  it('should enforce the maximum concurrent request limit', async () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 10,
      maxTokensPerMinute: 10000,
      maxConcurrent: 1
    });

    await limiter.acquire(1000);

    let secondAcquired = false;

    const secondRequest = limiter.acquire(1000).then(() => {
      secondAcquired = true;
    });

    // Allow the second request to enter the waiting queue.
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(secondAcquired).toBe(false);
    expect(limiter.getStatus().activeRequests).toBe(1);

    limiter.release();

    await secondRequest;

    expect(secondAcquired).toBe(true);
    expect(limiter.getStatus().activeRequests).toBe(1);

    limiter.release();

    expect(limiter.getStatus().activeRequests).toBe(0);
  });

  it('should enforce request and token limits', async () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 2,
      maxTokensPerMinute: 1500,
      maxConcurrent: 2
    });

    expect(limiter.canProceed(1000)).toBe(true);

    await limiter.acquire(1000);
    limiter.release();

    expect(limiter.canProceed(400)).toBe(true);
    expect(limiter.canProceed(600)).toBe(false);

    await limiter.acquire(400);
    limiter.release();

    expect(limiter.canProceed(100)).toBe(false);

    const status = limiter.getStatus();

    expect(status.requestsInWindow).toBe(2);
    expect(status.tokensInWindow).toBe(1400);
    expect(status.availableRequests).toBe(0);
    expect(status.availableTokens).toBe(100);
  });

  it('should reject requests exceeding the token limit', async () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 5,
      maxTokensPerMinute: 1000,
      maxConcurrent: 2
    });

    await expect(
      limiter.acquire(1500)
    ).rejects.toThrow();

    expect(limiter.getStatus().activeRequests).toBe(0);
  });

  it('should reject invalid rate-limit configuration', () => {
    expect(() => new RateLimiter({
      maxConcurrent: 0
    })).toThrow();

    expect(() => new RateLimiter({
      maxRequestsPerMinute: -1
    })).toThrow();
  });

  it('should update estimated token usage on release', async () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 5,
      maxTokensPerMinute: 2000,
      maxConcurrent: 1
    });

    await limiter.acquire(1000);

    limiter.release(750);

    expect(limiter.getStatus().tokensInWindow).toBe(750);
    expect(limiter.getStatus().availableTokens).toBe(1250);
  });

});