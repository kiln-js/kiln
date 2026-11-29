// HTTP errors and redirects that work in loaders, actions, and API routes.
// Throw an HttpError to stop rendering and return that status to the visitor.

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? defaultMessage(status));
    this.name = "HttpError";
    this.status = status;
  }
}

function defaultMessage(status: number): string {
  if (status === 404) return "Not found";
  if (status === 403) return "Forbidden";
  if (status === 401) return "Unauthorized";
  return "Error";
}

// Usage in a loader:  if (!post) notFound();
export function notFound(message?: string): never {
  throw new HttpError(404, message);
}

export function forbidden(message?: string): never {
  throw new HttpError(403, message);
}

// A validation failure is a 422 HttpError, so loaders, actions, and API
// routes can treat it like any other request error.
export class ValidationError extends HttpError {
  readonly errors: Record<string, string>;
  readonly values: Record<string, unknown>;

  constructor(
    errors: Record<string, string>,
    values: Record<string, unknown> = {},
    message = "Validation failed",
  ) {
    super(422, message);
    this.name = "ValidationError";
    this.errors = errors;
    this.values = values;
  }
}

// Usage in a loader or action: return redirect("/login");
// Returning (not throwing) keeps the redirect a normal value.
export function redirect(location: string, status: 301 | 302 | 303 | 307 | 308 = 303, headers?: HeadersInit): Response {
  const h = new Headers(headers);
  h.set("location", location);
  return new Response(null, { status, headers: h });
}