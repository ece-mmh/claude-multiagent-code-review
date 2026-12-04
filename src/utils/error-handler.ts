/**
 * Custom error class for review operations
 */
export class ReviewError extends Error {
  constructor(
    message: string,
    public code: string,
    public metadata?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ReviewError';
    Error.captureStackTrace(this, ReviewError);
  }
}

/**
 * Error codes for the review system
 */
export const ErrorCodes = {
  MISSING_API_KEY: 'MISSING_API_KEY',
  MISSING_GITHUB_TOKEN: 'MISSING_GITHUB_TOKEN',
  INVALID_CONFIG: 'INVALID_CONFIG',

  PR_NOT_FOUND: 'PR_NOT_FOUND',
  FILE_NOT_FOUND: 'FILE_NOT_FOUND',
  GITHUB_API_ERROR: 'GITHUB_API_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',

  AGENT_TIMEOUT: 'AGENT_TIMEOUT',
  AGENT_FAILED: 'AGENT_FAILED',
  STRUCTURED_OUTPUT_FAILED: 'STRUCTURED_OUTPUT_FAILED',

  RETRY_EXHAUSTED: 'RETRY_EXHAUSTED',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR'
} as const;

export type ErrorCode =
  typeof ErrorCodes[keyof typeof ErrorCodes];

/**
 * Retry an asynchronous operation with exponential backoff.
 *
 * maxRetries represents additional attempts after the first attempt.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  delayMs: number = 1000
): Promise<T> {
  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0) {
    throw new ReviewError(
      'maxRetries must be a non-negative integer',
      ErrorCodes.INVALID_CONFIG
    );
  }

  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new ReviewError(
      'delayMs must be a non-negative number',
      ErrorCodes.INVALID_CONFIG
    );
  }

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      // Stop after all retry attempts are exhausted.
      if (attempt === maxRetries) {
        break;
      }

      // Exponential backoff with random jitter.
      const backoff = delayMs * Math.pow(2, attempt);
      const jitter = Math.random() * 100;
      const waitMs = backoff + jitter;

      await new Promise<void>((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
  }

  throw new ReviewError(
    `Operation failed after ${maxRetries + 1} attempts`,
    ErrorCodes.RETRY_EXHAUSTED,
    {
      maxRetries,
      lastError:
        lastError instanceof Error
          ? lastError.message
          : String(lastError)
    }
  );
}

/**
 * Execute an asynchronous operation with a timeout.
 *
 * Note: Promise.race stops waiting but does not cancel
 * the underlying operation.
 */
export async function withTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs: number,
  errorMessage: string = 'Operation timed out'
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new ReviewError(
      'timeoutMs must be a positive number',
      ErrorCodes.INVALID_CONFIG
    );
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(
        new ReviewError(
          errorMessage,
          ErrorCodes.AGENT_TIMEOUT,
          { timeoutMs }
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      Promise.resolve().then(fn),
      timeoutPromise
    ]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Check if an error is a ReviewError.
 */
export function isReviewError(
  error: unknown
): error is ReviewError {
  return error instanceof ReviewError;
}

/**
 * Format an error for logging or display.
 */
export function formatError(error: unknown): string {
  if (isReviewError(error)) {
    return `[${error.code}] ${error.message}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}