import { afterEach, describe, expect, it } from "vitest";
import { dropKept, flushKept, keepUnsaved, keptCount, peekKept, subscribeKept } from "./kept";

afterEach(() => {
  for (const k of ["a", "b"]) dropKept(k);
});

describe("kept unsaved work", () => {
  it("holds a value until it is dropped", () => {
    keepUnsaved("a", { body: "draft" }, async () => true);
    expect(peekKept<{ body: string }>("a")?.body).toBe("draft");
    expect(peekKept("a")).toBeDefined(); // peeking doesn't take it
    dropKept("a");
    expect(peekKept("a")).toBeUndefined();
    expect(keptCount()).toBe(0);
  });

  it("lets go of what saves and keeps what still fails", async () => {
    keepUnsaved("a", 1, async () => true);
    keepUnsaved("b", 2, async () => false);
    await flushKept();
    expect(peekKept("a")).toBeUndefined();
    expect(peekKept("b")).toBe(2);
  });

  it("counts a save that throws as still unsaved", async () => {
    keepUnsaved("a", 1, async () => {
      throw new Error("Failed to fetch");
    });
    await flushKept();
    expect(peekKept("a")).toBe(1);
  });

  it("doesn't drop newer work held while a save was on its way", async () => {
    let release!: () => void;
    keepUnsaved("a", "old", () => new Promise<boolean>((r) => (release = () => r(true))));
    const flushing = flushKept();
    keepUnsaved("a", "new", async () => false);
    release();
    await flushing;
    expect(peekKept("a")).toBe("new");
  });
});

describe("watching what is kept", () => {
  it("tells watchers when something is held or let go", () => {
    let calls = 0;
    const stop = subscribeKept(() => calls++);
    keepUnsaved("a", 1, async () => true);
    dropKept("a");
    stop();
    keepUnsaved("b", 2, async () => true);
    expect(calls).toBe(2);
  });
});
