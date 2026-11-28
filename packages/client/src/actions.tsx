// packages/client/src/actions.tsx
// Client-side Server Action stubs, React hooks, and Progressive Enhancement <ActionForm />.

import {
  createElement,
  useCallback,
  useState,
  type FormEvent,
  type FormHTMLAttributes,
  type ReactNode,
} from "react";
import type { Infer, Schema } from "@kiln-js/core";

export interface ClientActionResult<TSchema extends Schema = Schema, TOutput = unknown> {
  ok: boolean;
  actionId: string;
  data?: TOutput;
  error?: string;
  errors?: Partial<Record<keyof TSchema, string>>;
  values?: Record<string, unknown>;
  revalidatedTags?: string[];
  revalidatedPaths?: string[];
  durationMs: number;
}

export interface CallableServerAction<TSchema extends Schema = Schema, TOutput = unknown> {
  (input: { [K in keyof TSchema]: Infer<TSchema[K]> } | Record<string, unknown>): Promise<
    ClientActionResult<TSchema, TOutput>
  >;
  readonly actionId: string;
  readonly formAction: string;
}

export async function callServerAction<TSchema extends Schema = Schema, TOutput = unknown>(
  actionId: string,
  input: Record<string, unknown>,
  endpoint = "/__kiln/action"
): Promise<ClientActionResult<TSchema, TOutput>> {
  const response = await fetch(`${endpoint}?id=${encodeURIComponent(actionId)}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "x-kiln-action-id": actionId,
      "x-kiln-rpc": "1",
    },
    body: JSON.stringify({ actionId, input }),
  });

  const payload = (await response.json()) as ClientActionResult<TSchema, TOutput>;
  return payload;
}

/**
 * Compiler target used by @kiln-js/vite-plugin when stripping server action bodies
 * from client bundles. Replaces the server implementation with an RPC stub.
 */
export function createActionStub<TSchema extends Schema = Schema, TOutput = unknown>(
  actionId: string,
  endpoint = "/__kiln/action"
): CallableServerAction<TSchema, TOutput> {
  const fn = async (input: Record<string, unknown>) =>
    callServerAction<TSchema, TOutput>(actionId, input, endpoint);

  return Object.assign(fn, {
    actionId,
    formAction: `${endpoint}?id=${encodeURIComponent(actionId)}`,
  });
}

export interface UseServerActionOptions<TSchema extends Schema, TOutput> {
  endpoint?: string;
  onSuccess?: (data: TOutput, result: ClientActionResult<TSchema, TOutput>) => void;
  onError?: (result: ClientActionResult<TSchema, TOutput>) => void;
}

export function useServerAction<TSchema extends Schema = Schema, TOutput = unknown>(
  action: CallableServerAction<TSchema, TOutput> | string,
  options: UseServerActionOptions<TSchema, TOutput> = {}
) {
  const actionId = typeof action === "string" ? action : action.actionId;
  const endpoint = options.endpoint ?? "/__kiln/action";

  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ClientActionResult<TSchema, TOutput> | null>(null);

  const execute = useCallback(
    async (input: { [K in keyof TSchema]: Infer<TSchema[K]> } | Record<string, unknown>) => {
      setPending(true);
      try {
        const res =
          typeof action === "function" && !options.endpoint
            ? await action(input)
            : await callServerAction<TSchema, TOutput>(
                actionId,
                input as Record<string, unknown>,
                endpoint
              );
        setResult(res);
        if (res.ok && res.data !== undefined) {
          options.onSuccess?.(res.data, res);
        } else if (!res.ok) {
          options.onError?.(res);
        }
        return res;
      } finally {
        setPending(false);
      }
    },
    [action, actionId, endpoint, options]
  );

  const reset = useCallback(() => {
    setResult(null);
    setPending(false);
  }, []);

  return {
    execute,
    pending,
    result,
    data: result?.ok ? result.data ?? null : null,
    error: result && !result.ok ? result.error ?? null : null,
    fieldErrors: (result && !result.ok ? result.errors ?? {} : {}) as Partial<
      Record<keyof TSchema, string>
    >,
    reset,
    actionId,
    formAction: `${endpoint}?id=${encodeURIComponent(actionId)}`,
  };
}

export interface ActionFormProps<TSchema extends Schema = Schema, TOutput = unknown>
  extends Omit<FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> {
  action: CallableServerAction<TSchema, TOutput> | string;
  endpoint?: string;
  progressiveEnhancement?: boolean;
  onResult?: (result: ClientActionResult<TSchema, TOutput>) => void;
  children: ReactNode;
}

/**
 * Progressive Enhancement Form component:
 * - Renders native `method="POST" action="/__kiln/action?id=..."` so forms work before hydration or without JS.
 * - Intercepts submit when hydrated to invoke the Server Action via fetch RPC without a full page reload.
 */
export function ActionForm<TSchema extends Schema = Schema, TOutput = unknown>(
  props: ActionFormProps<TSchema, TOutput>
) {
  const {
    action,
    endpoint = "/__kiln/action",
    progressiveEnhancement = true,
    onResult,
    children,
    ...rest
  } = props;

  const actionId = typeof action === "string" ? action : action.actionId;
  const formActionUrl = `${endpoint}?id=${encodeURIComponent(actionId)}`;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    if (!progressiveEnhancement) return; // Let native browser POST occur
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const input: Record<string, unknown> = {};
    formData.forEach((value, key) => {
      if (key !== "__kiln_action_id") {
        input[key] = typeof value === "string" ? value : value.name;
      }
    });
    const res = await callServerAction<TSchema, TOutput>(actionId, input, endpoint);
    onResult?.(res);
  };

  return createElement(
    "form",
    {
      ...rest,
      method: "POST",
      action: formActionUrl,
      onSubmit: handleSubmit,
    },
    createElement("input", {
      type: "hidden",
      name: "__kiln_action_id",
      value: actionId,
    }),
    children
  );
}
