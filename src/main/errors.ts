export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function asAppError(error: unknown, fallbackCode: string, fallbackMessage: string): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof Error && error.message) return new AppError(fallbackCode, error.message);
  return new AppError(fallbackCode, fallbackMessage);
}

export function errorText(error: unknown, fallback = 'Something went wrong.'): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return fallback;
}
