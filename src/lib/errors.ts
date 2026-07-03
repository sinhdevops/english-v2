/**
 * Every server action returns this instead of throwing across the
 * server/client boundary, so callers always get a typed, serializable result.
 */
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function err<T = never>(code: string, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

export class AppError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

export function toResult<T>(fn: () => T): Result<T> {
  try {
    return ok(fn());
  } catch (error) {
    if (error instanceof AppError) {
      return err(error.code, error.message);
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    return err("INTERNAL_ERROR", message);
  }
}

export async function toResultAsync<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await fn());
  } catch (error) {
    if (error instanceof AppError) {
      return err(error.code, error.message);
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    return err("INTERNAL_ERROR", message);
  }
}
