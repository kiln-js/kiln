import { describe, expect, test } from "bun:test";
import { action, isAction, v, ValidationError, HttpError } from "../src/index";

describe("action()", () => {
  const createPost = action(
    { title: v.string().min(3, "Too short."), published: v.boolean() },
    async (input) => ({ id: "p1", title: input.title, published: input.published })
  );

  test("validates input on a direct call and returns the typed value", async () => {
    const result = await createPost({ title: "Hello", published: "on" });
    expect(result).toEqual({ id: "p1", title: "Hello", published: true });
  });

  test("throws ValidationError with per-field messages for bad input", async () => {
    const error = await createPost({ title: "Hi", published: "yes" }).catch((e) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(422);
    expect(error.errors.title).toBe("Too short.");
  });

  test("missing input is treated as an empty object", async () => {
    const error = await createPost(undefined as never).catch((e) => e);
    expect(error.errors.title).toBe("This field is required.");
  });

  test("without a schema the input passes through unchanged", async () => {
    const echo = action(async (input: { n: number }) => input.n * 2);
    expect(await echo({ n: 21 })).toBe(42);
  });

  test("the handler receives the call context", async () => {
    const request = new Request("http://localhost/");
    const probe = action(async (_input: unknown, ctx) => ctx.request?.url);
    expect(await probe(null, { request })).toBe("http://localhost/");
  });

  test("isAction is true only for functions made by action()", () => {
    expect(isAction(createPost)).toBe(true);
    expect(isAction(async () => 1)).toBe(false);
    expect(isAction("createPost")).toBe(false);
    expect(isAction(undefined)).toBe(false);
  });
});
