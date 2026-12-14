import { describe, expect, it } from "vitest";
import { boundaryStats, dueToReach, energy, lastContact, mutuality, nextBirthday, upcomingBirthdays, type Person } from "./people";

const person = (id: string, extra: Partial<Person> = {}): Person => ({
  id,
  name: id,
  relation: "",
  contact: "",
  birth_month: null,
  birth_day: null,
  birth_year: null,
  reach_every_days: null,
  notes: "",
  created_at: "2026-01-01T12:00:00",
  updated_at: "",
  archived_at: null,
  ...extra,
});

describe("reaching out", () => {
  it("finds the latest contact per person", () => {
    const m = lastContact([{ person_id: "a", day: "2026-11-01" }, { person_id: "a", day: "2026-12-01" }, { person_id: "b", day: "2026-10-10" }]);
    expect([m.get("a"), m.get("b")]).toEqual(["2026-12-01", "2026-10-10"]);
  });
  it("lists who's overdue, most overdue for their rhythm first", () => {
    const people = [person("weekly", { reach_every_days: 7 }), person("monthly", { reach_every_days: 30 }), person("fine", { reach_every_days: 30 }), person("none"), person("never", { reach_every_days: 365 })];
    const last = new Map([["weekly", "2026-12-01"], ["monthly", "2026-11-01"], ["fine", "2026-12-10"], ["none", "2020-01-01"]]);
    const due = dueToReach(people, last, "2026-12-14");
    expect(due.map((d) => [d.person.id, d.days])).toEqual([["weekly", 13], ["monthly", 43]]);
    expect(dueToReach(people, last, "2027-01-02").map((d) => d.person.id)).toContain("never");
  });
});

describe("birthdays", () => {
  it("finds the next one and the age", () => {
    expect(nextBirthday({ birth_month: 12, birth_day: 20, birth_year: 1990 }, "2026-12-14")).toEqual({ day: "2026-12-20", days: 6, turns: 36 });
    expect(nextBirthday({ birth_month: 1, birth_day: 3, birth_year: null }, "2026-12-14")).toEqual({ day: "2027-01-03", days: 20, turns: null });
    expect(nextBirthday({ birth_month: 12, birth_day: 14, birth_year: null }, "2026-12-14")?.days).toBe(0);
    expect(nextBirthday({ birth_month: null, birth_day: null, birth_year: null }, "2026-12-14")).toBeNull();
  });
  it("puts 29 February on the 28th in other years", () => {
    expect(nextBirthday({ birth_month: 2, birth_day: 29, birth_year: null }, "2026-12-14")?.day).toBe("2027-02-28");
    expect(nextBirthday({ birth_month: 2, birth_day: 29, birth_year: null }, "2027-12-14")?.day).toBe("2028-02-29");
  });
  it("lists the next month's, soonest first, skipping archived", () => {
    const list = upcomingBirthdays([person("later", { birth_month: 1, birth_day: 10 }), person("soon", { birth_month: 12, birth_day: 16 }), person("gone", { birth_month: 12, birth_day: 15, archived_at: "x" }), person("far", { birth_month: 6, birth_day: 1 })], "2026-12-14");
    expect(list.map((b) => b.person.id)).toEqual(["soon", "later"]);
  });
});

describe("patterns", () => {
  it("needs three feelings before naming a lean", () => {
    expect(energy([{ feeling: -1 }, { feeling: -1 }]).lean).toBeNull();
    expect(energy([{ feeling: 1 }, { feeling: 1 }, { feeling: 0 }, { feeling: null }]).lean).toBe("energising");
    expect(energy([{ feeling: -1 }, { feeling: -1 }, { feeling: 1 }]).lean).toBe("draining");
    expect(energy([{ feeling: -1 }, { feeling: 0 }, { feeling: 1 }]).lean).toBe("mixed");
  });
  it("needs four before saying who reaches out", () => {
    expect(mutuality([{ initiated: "me" }, { initiated: "me" }, { initiated: "me" }]).lean).toBeNull();
    expect(mutuality([{ initiated: "me" }, { initiated: "me" }, { initiated: "me" }, { initiated: "them" }]).lean).toBe("mostly-me");
    expect(mutuality([{ initiated: "me" }, { initiated: "them" }, { initiated: "both" }, { initiated: "them" }]).lean).toBe("balanced");
  });
  it("tracks boundary practice", () => {
    const s = boundaryStats([
      { day: "2026-12-10", response: "held", feeling: 4 },
      { day: "2026-12-01", response: "held", feeling: 4 },
      { day: "2026-11-20", response: "partly", feeling: 2 },
      { day: "2026-11-01", response: "not_this_time", feeling: 1 },
    ]);
    expect(s).toEqual({ total: 4, held: 2, partly: 1, easier: "easier" });
    expect(boundaryStats([{ day: "2026-12-10", response: "held", feeling: 3 }]).easier).toBeNull();
  });
});
