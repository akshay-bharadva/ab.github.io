import { describe, expect, it } from "vitest";
import { slugSchema } from "./schemas";
import { NO_ITEMS_SLUG, slugParams } from "./static-params";

describe("slugParams", () => {
  it("lists every item", () => {
    expect(slugParams([{ slug: "a" }, { slug: "b-c" }])).toEqual([{ slug: "a" }, { slug: "b-c" }]);
  });
  it("gives an empty collection one stand-in page, so the static export still builds", () => {
    expect(slugParams([])).toEqual([{ slug: NO_ITEMS_SLUG }]);
  });
  it("uses a slug no real item can have", () => {
    expect(slugSchema.safeParse(NO_ITEMS_SLUG).success).toBe(false);
  });
});
