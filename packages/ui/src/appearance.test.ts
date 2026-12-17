// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { createAppearance } from "./appearance";
import { THEMES } from "./themes";

const system = { matches: true, fire: () => {}, addEventListener: vi.fn() };
const root = document.documentElement;
const bg = () => root.style.getPropertyValue("--bg");
const create = (saved?: unknown) => {
  const save = vi.fn();
  return { save, setting: createAppearance(root, { load: () => saved, save }, system as never) };
};

beforeEach(() => {
  system.matches = true;
  system.addEventListener = vi.fn((_: string, fn: () => void) => (system.fire = fn));
});

it("starts from the saved choice, or the system when it is missing or unknown", () => {
  expect(create("light").setting.get()).toBe("light");
  expect(bg()).toBe(THEMES.light.bg);
  expect(create("plaid").setting.get()).toBe("system");
  expect(bg()).toBe(THEMES.dark.bg);
});

it("follows the system only while set to match it", () => {
  const { setting } = create();
  system.matches = false;
  system.fire();
  expect(bg()).toBe(THEMES.light.bg);
  setting.set("dark");
  system.fire();
  expect(bg()).toBe(THEMES.dark.bg);
});

it("saves a change and tells listeners once", () => {
  const { setting, save } = create();
  const heard = vi.fn();
  const stop = setting.subscribe(heard);
  setting.set("light");
  setting.set("light");
  stop();
  setting.set("dark");
  expect(heard).toHaveBeenCalledTimes(1);
  expect(save.mock.calls).toEqual([["light"], ["dark"]]);
});
