import type { ApiResult } from '@shared/types';

export class DesktopError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'DesktopError';
  }
}

/** Unwrap the main-process result envelope or throw a code-carrying error. */
export async function call<T>(promise: Promise<ApiResult<T>>): Promise<T> {
  const result = await promise;
  if (!result.ok) throw new DesktopError(result.error.code, result.error.message);
  return result.data;
}

export function messageFrom(error: unknown, fallback = 'Something went wrong.'): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return fallback;
}
