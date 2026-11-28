// Server actions: plain async functions that run on the server.
//
//   export const createTodo = action(
//     { title: v.string().min(1).max(120) },
//     async (input) => db.todos.insert(input.title)
//   );
//
// Input is validated on every call, whether it came over HTTP or from server
// code calling the function directly. Invalid input throws ValidationError.

import { ValidationError } from "./errors";
import { validate, type Infer, type Schema } from "./validate";

export interface ActionCallContext {
  request?: Request;
}

export type ActionFunction<I, O> = (input: I, ctx?: ActionCallContext) => Promise<O>;

const ACTION_MARK = Symbol.for("kiln.action");

type Handler<I, O> = (input: I, ctx: ActionCallContext) => O | Promise<O>;

export function action<S extends Schema, O>(
  schema: S,
  fn: Handler<{ [K in keyof S]: Infer<S[K]> }, O>
): ActionFunction<Record<string, unknown>, Awaited<O>>;
export function action<I, O>(fn: Handler<I, O>): ActionFunction<I, Awaited<O>>;
export function action(...args: unknown[]): unknown {
  const [schema, fn] = args.length === 2 ? [args[0] as Schema, args[1] as Handler<unknown, unknown>] : [null, args[0] as Handler<unknown, unknown>];

  const run = async (input: unknown, ctx: ActionCallContext = {}) => {
    let value = input;
    if (schema) {
      const result = validate(schema, (input ?? {}) as Record<string, unknown>);
      if (!result.ok) throw new ValidationError(result.errors as Record<string, string>);
      value = result.data;
    }
    return fn(value, ctx);
  };
  Object.defineProperty(run, ACTION_MARK, { value: true });
  return run;
}

// True for functions created by action(). The server only calls these.
export function isAction(value: unknown): value is ActionFunction<unknown, unknown> {
  return typeof value === "function" && (value as unknown as Record<symbol, unknown>)[ACTION_MARK] === true;
}
