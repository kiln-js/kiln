// Calls a server action over HTTP. The Kiln plugin replaces each exported action
// in a "use server" module with a stub that calls this function, so application
// code calls the action as if it were local.

export class ActionError extends Error {
  readonly status: number;
  // Per-field messages, present when the input failed validation (status 422).
  readonly errors?: Record<string, string>;

  constructor(message: string, status: number, errors?: Record<string, string>) {
    super(message);
    this.name = "ActionError";
    this.status = status;
    this.errors = errors;
  }
}

export async function callAction<O>(id: string, input: unknown): Promise<O> {
  const res = await fetch(`/__kiln/action/${encodeURIComponent(id)}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(input ?? null),
  });

  const text = await res.text();
  let body: { error?: string; errors?: Record<string, string> } | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Middleware can answer with plain text, such as "Too many requests".
  }

  if (!res.ok) {
    const message = body?.error ?? (text.trim() || `Action failed with status ${res.status}`);
    throw new ActionError(message, res.status, body?.errors);
  }
  return body as O;
}
