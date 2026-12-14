import { describe, expect, it } from "vitest";
import { every, type Page } from "./paging";

/** A fake table of `total` rows that answers at most `cap` per request, with or without a count. */
function fake(total: number, cap: number, withCount = true) {
  const calls: [number, number][] = [];
  const query = () => ({
    range: async (from: number, to: number): Promise<Page> => {
      calls.push([from, to]);
      const end = Math.min(to + 1, from + cap, total);
      return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null, count: withCount ? total : null };
    },
  });
  return { query, calls };
}
const noError = (e: Page["error"]) => {
  if (e) throw new Error(e.message);
};

describe("every", () => {
  it("returns a small table in one request", async () => {
    const f = fake(3, 1000);
    expect(await every(f.query, noError)).toEqual([0, 1, 2]);
    expect(f.calls).toEqual([[0, 999]]);
  });
  it("pages past the server's 1000-row cap", async () => {
    const f = fake(2500, 1000);
    const rows = await every<number>(f.query, noError);
    expect(rows.length).toBe(2500);
    expect(rows.at(-1)).toBe(2499);
    expect(f.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });
  it("still gets everything when the server's cap is below the page size", async () => {
    const f = fake(1200, 500);
    expect((await every<number>(f.query, noError)).length).toBe(1200);
  });
  it("without a count, stops at a short page", async () => {
    const f = fake(1500, 1000, false);
    expect((await every<number>(f.query, noError)).length).toBe(1500);
    expect(f.calls.length).toBe(2);
  });
  it("an exact multiple of the page stops on the count, not an extra request", async () => {
    const f = fake(2000, 1000);
    await every(f.query, noError);
    expect(f.calls.length).toBe(2);
  });
  it("raises errors", async () => {
    const query = () => ({ range: async (): Promise<Page> => ({ data: null, error: { message: "boom" }, count: null }) });
    await expect(every(query, noError)).rejects.toThrow("boom");
  });
});
