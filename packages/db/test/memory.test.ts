// Runs the shared adapter contract against memoryAdapter, and tests what is specific to it.
import { describe, expect, test } from "bun:test";
import { HttpError } from "@kiln-js/core";
import { DbError, createDb, memoryAdapter } from "../src/index";
import { runAdapterContract } from "../src/contract";

runAdapterContract("memory", () => memoryAdapter());

interface Note {
  id: string;
  text: string;
  meta?: { pinned: boolean };
}

describe("memoryAdapter specifics", () => {
  test("get and insert return copies, so mutating them does not change the store", async () => {
    const notes = memoryAdapter().collection<Note>("notes");
    const created = await notes.insert({ id: "n", text: "hi", meta: { pinned: false } });
    created.meta!.pinned = true;
    const read = await notes.get("n");
    expect(read?.meta?.pinned).toBe(false);
    read!.text = "changed";
    expect((await notes.get("n"))?.text).toBe("hi");
  });

  test("a transaction does not expose writes to the parent until it commits", async () => {
    const adapter = memoryAdapter();
    const notes = adapter.collection<Note>("notes");
    await adapter.transaction(async (tx) => {
      await tx.collection<Note>("notes").insert({ id: "n", text: "draft" });
      expect(await notes.get("n")).toBeNull();
    });
    expect(await notes.get("n")).not.toBeNull();
  });

  test("the _migrations collection is hidden from user code", () => {
    const adapter = memoryAdapter();
    expect(() => adapter.collection("_migrations")).toThrow(DbError);
  });

  test("migrations with duplicate ids are rejected before anything runs", async () => {
    let ran = false;
    const adapter = memoryAdapter();
    const error = await adapter
      .migrate([
        { id: "same", up: async () => void (ran = true) },
        { id: "same", up: async () => {} },
      ])
      .catch((e) => e);
    expect(error).toBeInstanceOf(DbError);
    expect(ran).toBe(false);
  });

  test("createDb.one resolves the value, or throws a 404 HttpError for null", async () => {
    const db = createDb(memoryAdapter());
    const notes = db.collection<Note>("notes");
    await notes.insert({ id: "n", text: "hi" });
    expect(await db.one(notes.get("n"))).toEqual({ id: "n", text: "hi" });

    const error = await db.one(notes.get("missing")).catch((e) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(404);
  });

  test("createDb transactions give the callback a db that has one()", async () => {
    const db = createDb(memoryAdapter());
    const result = await db.transaction(async (tx) => {
      await tx.collection<Note>("notes").insert({ id: "n", text: "hi" });
      return tx.one(tx.collection<Note>("notes").get("n"));
    });
    expect(result.text).toBe("hi");
  });
});
