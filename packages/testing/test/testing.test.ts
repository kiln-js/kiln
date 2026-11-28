import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { action, v } from "@kiln-js/core";
import { actionModule, apiRoute, formBody, page, testApp } from "../src/index";

const home = {
  default: () => createElement("h1", null, "Home"),
  loader: () => ({ greeting: "hello" }),
};

const todos = {
  addTodo: action({ title: v.string().min(3, "Too short.") }, async (input) => ({ title: input.title })),
};

describe("testApp", () => {
  test("renders a page route", async () => {
    const app = testApp({ routes: [page("/", home)] });
    const res = await app.get("/");

    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<h1>Home</h1>");
  });

  test("calls API routes with a JSON body", async () => {
    const app = testApp({
      api: [
        apiRoute("/api/echo", {
          POST: async ({ request }) => Response.json(await request.json()),
        }),
      ],
    });

    const res = await app.post("/api/echo", { hello: "world" });
    expect(await res.json()).toEqual({ hello: "world" });
  });

  test("calls a server action the same way the browser does", async () => {
    const app = testApp({ actions: [actionModule("actions/todos.ts", todos)] });

    const ok = await app.action("actions/todos.ts", "addTodo", { title: "Buy milk" });
    expect(await ok.json()).toEqual({ title: "Buy milk" });

    const invalid = await app.action("actions/todos.ts", "addTodo", { title: "x" });
    expect(invalid.status).toBe(422);
    expect((await invalid.json()).errors.title).toBe("Too short.");
  });

  test("posts a form to an action and gets a redirect", async () => {
    const app = testApp({ actions: [actionModule("actions/todos.ts", todos)] });
    const url = `/__kiln/action/${encodeURIComponent("actions/todos.ts#addTodo")}`;

    const res = await app.post(url, formBody({ title: "Buy milk" }), {
      headers: { origin: "http://localhost", referer: "http://localhost/todos" },
    });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/todos");
  });

  test("applies middleware to pages, API routes and actions", async () => {
    const app = testApp({
      routes: [page("/", home)],
      api: [apiRoute("/api/ping", { GET: () => Response.json({ pong: true }) })],
      actions: [actionModule("actions/todos.ts", todos)],
      middleware: [
        {
          paths: ["/api", "/__kiln/action"],
          run: (req, next) => (req.headers.get("x-token") === "secret" ? next() : new Response("Nope", { status: 401 })),
        },
      ],
    });

    expect((await app.get("/")).status).toBe(200);
    expect((await app.get("/api/ping")).status).toBe(401);
    expect((await app.get("/api/ping", { headers: { "x-token": "secret" } })).status).toBe(200);
    expect((await app.action("actions/todos.ts", "addTodo", { title: "Buy milk" })).status).toBe(401);
  });

  test("unknown paths get the 404 page", async () => {
    const app = testApp({ routes: [page("/", home)] });
    expect((await app.get("/nothing-here")).status).toBe(404);
  });
});
