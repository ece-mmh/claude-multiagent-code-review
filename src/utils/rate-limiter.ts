/**
 * Rate Limiter for API requests and token usage
 */

export interface RateLimiterConfig {
  maxRequestsPerMinute: number;
  maxTokensPerMinute: number;
  maxConcurrent: number;
}

export const DEFAULT_RATE_LIMITS: RateLimiterConfig = {
  maxRequestsPerMinute: 50,
  maxTokensPerMinute: 100000,
  maxConcurrent: 5
};

interface RequestRecord {
  timestamp: number;
  tokens: number;
}

const WINDOW_MS = 60000;

const sleep = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms));

/**
 * Sliding-window rate limiter
 */
export class RateLimiter {
  private config: RateLimiterConfig;
  private requestHistory: RequestRecord[] = [];
  private activeRequests = 0;
  private waitQueue: Array<() => void> = [];

  constructor(config: Partial<RateLimiterConfig> = {}) {
    this.config = {
      ...DEFAULT_RATE_LIMITS,
      ...config
    };

    const {
      maxRequestsPerMinute,
      maxTokensPerMinute,
      maxConcurrent
    } = this.config;

    if (
      !Number.isSafeInteger(maxRequestsPerMinute) ||
      maxRequestsPerMinute <= 0 ||
      !Number.isSafeInteger(maxTokensPerMinute) ||
      maxTokensPerMinute <= 0 ||
      !Number.isSafeInteger(maxConcurrent) ||
      maxConcurrent <= 0
    ) {
      throw new Error(
        'Rate limits must be positive integers'
      );
    }
  }

  /**
   * Acquire capacity for a request.
   */
  async acquire(estimatedTokens: number = 1000): Promise<void> {
    if (
      !Number.isSafeInteger(estimatedTokens) ||
      estimatedTokens < 0 ||
      estimatedTokens > this.config.maxTokensPerMinute
    ) {
      throw new Error(
        'Estimated tokens must be non-negative and within the token limit'
      );
    }

    while (true) {
      // Wait until concurrent capacity becomes available.
      if (this.activeRequests >= this.config.maxConcurrent) {
        await this.waitForSlot();
        continue;
      }

      // Wait until request and token limits allow execution.
      await this.waitForRateLimit(estimatedTokens);

      // Recheck after waiting.
      if (!this.canProceed(estimatedTokens)) {
        continue;
      }

      // Reserve capacity synchronously.
      this.activeRequests++;

      this.requestHistory.push({
        timestamp: Date.now(),
        tokens: estimatedTokens
      });

      return;
    }
  }

  /**
   * Release a request slot.
   */
  release(actualTokens?: number): void {
    if (this.activeRequests === 0) {
      return;
    }

    this.activeRequests--;

    if (
      actualTokens !== undefined &&
      Number.isFinite(actualTokens) &&
      actualTokens >= 0 &&
      this.requestHistory.length > 0
    ) {
      const lastRequest =
        this.requestHistory[this.requestHistory.length - 1];

      if (lastRequest !== undefined) {
        lastRequest.tokens = actualTokens;
      }
    }

    // Wake the next waiting request.
    const next = this.waitQueue.shift();

    if (next) {
      next();
    }
  }

  /**
   * Get current rate limit status.
   */
  getStatus(): {
    activeRequests: number;
    requestsInWindow: number;
    tokensInWindow: number;
    availableRequests: number;
    availableTokens: number;
  } {
    this.pruneOldRecords();

    const requestsInWindow = this.requestHistory.length;

    const tokensInWindow = this.requestHistory.reduce(
      (sum, record) => sum + record.tokens,
      0
    );

    return {
      activeRequests: this.activeRequests,
      requestsInWindow,
      tokensInWindow,

      availableRequests: Math.max(
        0,
        this.config.maxRequestsPerMinute - requestsInWindow
      ),

      availableTokens: Math.max(
        0,
        this.config.maxTokensPerMinute - tokensInWindow
      )
    };
  }

  /**
   * Check whether a request can proceed immediately.
   */
  canProceed(estimatedTokens: number = 1000): boolean {
    this.pruneOldRecords();

    if (
      !Number.isSafeInteger(estimatedTokens) ||
      estimatedTokens < 0 ||
      estimatedTokens > this.config.maxTokensPerMinute
    ) {
      return false;
    }

    const requestsInWindow = this.requestHistory.length;

    const tokensInWindow = this.requestHistory.reduce(
      (sum, record) => sum + record.tokens,
      0
    );

    return (
      this.activeRequests < this.config.maxConcurrent &&
      requestsInWindow < this.config.maxRequestsPerMinute &&
      tokensInWindow + estimatedTokens <=
        this.config.maxTokensPerMinute
    );
  }

  /**
   * Wait for a concurrent request slot.
   */
  private async waitForSlot(): Promise<void> {
    return new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
    });
  }

  /**
   * Wait for sliding-window capacity.
   */
  private async waitForRateLimit(
    estimatedTokens: number
  ): Promise<void> {
    while (!this.canProceed(estimatedTokens)) {
      this.pruneOldRecords();

      // Concurrency is managed separately by waitForSlot().
      if (this.activeRequests >= this.config.maxConcurrent) {
        return;
      }

      const oldestRequest = this.requestHistory[0];

      if (!oldestRequest) {
        return;
      }

      const expirationTime =
        oldestRequest.timestamp + WINDOW_MS;

      const remainingTime =
        expirationTime - Date.now() + 100;

      const waitTime = Math.min(
        Math.max(100, remainingTime),
        5000
      );

      await sleep(waitTime);
    }
  }

  /**
   * Remove records older than 60 seconds.
   */
  private pruneOldRecords(): void {
    const cutoff = Date.now() - WINDOW_MS;

    this.requestHistory = this.requestHistory.filter(
      record => record.timestamp > cutoff
    );
  }
}

/**
 * Execute an asynchronous operation with rate limiting.
 */
export async function withRateLimit<T>(
  rateLimiter: RateLimiter,
  fn: () => Promise<T>,
  estimatedTokens: number = 1000
): Promise<T> {
  await rateLimiter.acquire(estimatedTokens);

  try {
    return await fn();
  } finally {
    rateLimiter.release();
  }
}

/**
 * Global rate limiter instance.
 */
export const globalRateLimiter = new RateLimiter();