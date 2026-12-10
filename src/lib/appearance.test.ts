import { describe, expect, it } from "vitest";
import { SKINS, buildAppearanceScript, isDarkOnly, resolveAppearance } from "./appearance";

const site = { defaultSkin: "minimal" as const, allowVisitorSwitch: true };

describe("resolveAppearance", () => {
  it("falls back to the site default when nothing is stored", () => {
    expect(resolveAppearance(null, site)).toEqual({ skin: "minimal", mode: "system", motion: "full", accentHue: null });
  });

  it("keeps valid stored preferences", () => {
    expect(resolveAppearance({ skin: "cyber", mode: "light", motion: "reduced", accentHue: 45 }, site)).toEqual({
      skin: "cyber",
      mode: "light",
      motion: "reduced",
      accentHue: 45,
    });
  });

  it("drops invalid values instead of breaking the page", () => {
    expect(resolveAppearance({ skin: "nope", mode: "neon", motion: 3, accentHue: 999 }, site)).toEqual({
      skin: "minimal",
      mode: "system",
      motion: "full",
      accentHue: null,
    });
  });

  it("lets a ?theme= link win over the stored choice", () => {
    expect(resolveAppearance({ skin: "field" }, site, "aurora").skin).toBe("aurora");
    expect(resolveAppearance({ skin: "field" }, site, "bogus").skin).toBe("field");
  });

  it("ignores visitor choices when the owner locks the theme", () => {
    const locked = { defaultSkin: "field" as const, allowVisitorSwitch: false };
    expect(resolveAppearance({ skin: "cyber" }, locked, "aurora").skin).toBe("field");
  });
});

describe("skins", () => {
  it("marks the dark-only themes", () => {
    expect(isDarkOnly("cyber")).toBe(true);
    expect(isDarkOnly("aurora")).toBe(true);
    expect(isDarkOnly("minimal")).toBe(false);
  });

  it("every skin has CSS tokens", async () => {
    const { readFile } = await import("node:fs/promises");
    const css = await readFile("src/app/globals.css", "utf8");
    for (const s of SKINS) expect(css, s.id).toContain(`[data-skin="${s.id}"]`);
  });

  it("produces a pre-paint script that parses", () => {
    expect(() => new Function(buildAppearanceScript(site))).not.toThrow();
  });
});
