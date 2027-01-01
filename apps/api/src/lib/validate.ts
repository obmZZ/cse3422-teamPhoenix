import type { z } from 'zod';
import { ApiError } from './errors.js';

/** Convert Zod issues into field-level messages the UI can render inline. */
function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : 'form';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

export function parseBody<T extends z.ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw ApiError.badRequest(
      'Please check the highlighted fields and try again.',
      fieldErrors(result.error),
    );
  }
  return result.data;
}

export function parseQuery<T extends z.ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw ApiError.badRequest('One or more filters are invalid.', fieldErrors(result.error));
  }
  return result.data;
}
