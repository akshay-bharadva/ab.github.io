import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("CONTENT_SOURCE=database", () => {
  it("refuses to build from the example files when Supabase isn't configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("CONTENT_SOURCE", "database");
    const { getRepo } = await import("./index");
    expect(() => getRepo()).toThrow(/CONTENT_SOURCE=database, but Supabase is not configured/);
  });

  it("without it, a static build uses content/ as before", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("CONTENT_SOURCE", "");
    const { getRepo } = await import("./index");
    expect((await getRepo().site()).name).toBeTruthy();
  });
});
