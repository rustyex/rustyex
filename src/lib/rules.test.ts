import { describe, expect, it } from "vitest";
import { checkRule, describeRule, matches, parseRules, planRules, type Rule, type RuleRoom } from "./rules";

const rule = (p: Partial<Rule>): Rule => ({ id: "x", nameOp: "contains", nameText: "", spaceType: "any", action: "mute", value: "", ...p });
const room = (p: Partial<RuleRoom>): RuleRoom => ({ id: "r1", title: "Customer Acme", isDirect: false, folder: null, muted: false, ...p });
const SAT = new Date(2026, 0, 3, 10);
const MON = new Date(2026, 0, 5, 10);

describe("matches", () => {
  it("compares the name without case", () => {
    expect(matches(rule({ nameText: "customer" }), room({}))).toBe(true);
    expect(matches(rule({ nameOp: "startsWith", nameText: "acme" }), room({}))).toBe(false);
    expect(matches(rule({ nameOp: "endsWith", nameText: "ACME" }), room({}))).toBe(true);
    expect(matches(rule({ nameOp: "equals", nameText: "customer acme" }), room({}))).toBe(true);
  });
  it("checks the type", () => {
    expect(matches(rule({ spaceType: "direct" }), room({}))).toBe(false);
    expect(matches(rule({ spaceType: "group" }), room({}))).toBe(true);
    expect(matches(rule({ spaceType: "direct" }), room({ isDirect: true }))).toBe(true);
  });
});

describe("checkRule", () => {
  it("rejects a rule that matches everything", () => expect(checkRule(rule({}))).not.toBeNull());
  it("needs a folder name", () => expect(checkRule(rule({ nameText: "a", action: "folder" }))).not.toBeNull());
  it("accepts a good rule", () => expect(checkRule(rule({ nameText: "a", action: "folder", value: "Customers" }))).toBeNull());
});

describe("planRules", () => {
  it("moves a space to a folder once", () => {
    const rules = [rule({ nameText: "customer", action: "folder", value: "Customers" })];
    const plan = planRules(rules, [room({})], MON, []);
    expect(plan.patches).toEqual([{ roomId: "r1", folder: "Customers" }]);
    expect(planRules(rules, [room({ folder: "Customers" })], MON, []).patches).toEqual([]);
  });
  it("sets the notification level", () => {
    const rules = [rule({ nameText: "customer", action: "notify", value: "mentions" })];
    expect(planRules(rules, [room({})], MON, []).patches).toEqual([{ roomId: "r1", notify: "mentions" }]);
    expect(planRules(rules, [room({ notify: "mentions" })], MON, []).patches).toEqual([]);
  });
  it("mutes", () => {
    const plan = planRules([rule({ nameText: "customer" })], [room({})], MON, []);
    expect(plan.patches).toEqual([{ roomId: "r1", muted: true }]);
  });
  it("mutes on a weekend and unmutes on a weekday", () => {
    const rules = [rule({ nameText: "customer", action: "muteWeekends" })];
    const sat = planRules(rules, [room({})], SAT, []);
    expect(sat.patches).toEqual([{ roomId: "r1", muted: true }]);
    expect(sat.weekendMuted).toEqual(["r1"]);
    const again = planRules(rules, [room({ muted: true })], SAT, sat.weekendMuted);
    expect(again.patches).toEqual([]);
    const mon = planRules(rules, [room({ muted: true })], MON, sat.weekendMuted);
    expect(mon.patches).toEqual([{ roomId: "r1", muted: false }]);
    expect(mon.weekendMuted).toEqual([]);
  });
  it("leaves a space alone that the user muted before", () => {
    const rules = [rule({ nameText: "customer", action: "muteWeekends" })];
    const sat = planRules(rules, [room({ muted: true })], SAT, []);
    expect(sat.patches).toEqual([]);
    expect(planRules(rules, [room({ muted: true })], MON, sat.weekendMuted).patches).toEqual([]);
  });
  it("unmutes on a weekday after the rule is gone", () => {
    const mon = planRules([], [room({ muted: true })], MON, ["r1"]);
    expect(mon.patches).toEqual([{ roomId: "r1", muted: false }]);
  });
  it("lets a later folder rule win", () => {
    const rules = [
      rule({ nameText: "customer", action: "folder", value: "A" }),
      rule({ nameText: "acme", action: "folder", value: "B" }),
    ];
    expect(planRules(rules, [room({})], MON, []).patches).toEqual([{ roomId: "r1", folder: "B" }]);
  });
});

describe("parseRules and describeRule", () => {
  it("ignores broken data", () => {
    expect(parseRules(null)).toEqual([]);
    expect(parseRules("{")).toEqual([]);
    expect(parseRules(JSON.stringify([{ id: 1 }, rule({ id: "ok", nameText: "a" })]))).toHaveLength(1);
  });
  it("describes a rule in a sentence", () => {
    expect(describeRule(rule({ nameText: "acme", action: "folder", value: "Customers" }))).toBe('For a space whose name contains "acme": move to folder Customers.');
  });
});
