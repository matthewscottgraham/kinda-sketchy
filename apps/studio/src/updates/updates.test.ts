// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateInfo, UpdateProgress, Updates } from "./api";
import { createUpdateChecks } from "./updates";

const NEWER: UpdateInfo = { version: "0.3.0", currentVersion: "0.2.0", notes: "- A fix" };

/** An updater that finds `found`, and installs by reporting progress then never returning. */
function fakeApi(found: UpdateInfo | null, overrides: Partial<Updates> = {}): Updates {
  return {
    supported: async () => true,
    check: async () => found,
    install: async () => {},
    ...overrides,
  };
}

const checksWith = (api: Updates, settle = async () => true) => {
  const checks = createUpdateChecks({ api, settle });
  checks.store.setState({ supported: true });
  return checks;
};

beforeEach(() => localStorage.clear());

describe("looking for updates", () => {
  it("offers a newer version, and says nothing when a quiet look finds none", async () => {
    const checks = checksWith(fakeApi(NEWER));
    await checks.check(false);
    expect(checks.store.getState().status).toEqual({ kind: "available", info: NEWER });

    const none = checksWith(fakeApi(null));
    await none.check(false);
    expect(none.store.getState().status).toEqual({ kind: "idle" });
  });

  it("answers a look you asked for, even with nothing to report", async () => {
    const checks = checksWith(fakeApi(null));
    await checks.check(true);
    expect(checks.store.getState().status).toEqual({ kind: "latest" });
  });

  it("reports a failed look only when you asked for it", async () => {
    const api = fakeApi(null, { check: () => Promise.reject(new Error("Offline")) });
    const quiet = checksWith(api);
    await quiet.check(false);
    expect(quiet.store.getState().status).toEqual({ kind: "idle" });

    const asked = checksWith(api);
    await asked.check(true);
    expect(asked.store.getState().status).toMatchObject({ kind: "error", message: expect.stringContaining("Offline") });
  });

  it("does nothing at all where the build cannot update itself", async () => {
    const check = vi.fn(async () => NEWER);
    const checks = createUpdateChecks({ api: fakeApi(NEWER, { check }), settle: async () => true });
    await checks.check(true);
    expect(check).not.toHaveBeenCalled();
    expect(checks.store.getState().status).toEqual({ kind: "idle" });
  });

  it("puts a version off until asked again, and keeps offering any other", async () => {
    const checks = checksWith(fakeApi(NEWER));
    await checks.check(false);
    checks.dismiss();
    expect(checks.store.getState()).toMatchObject({ status: { kind: "idle" }, later: ["0.3.0"] });
    await checks.check(false);
    expect(checks.store.getState().status).toEqual({ kind: "idle" });
    // Asking yourself always answers, put off or not.
    await checks.check(true);
    expect(checks.store.getState().status).toEqual({ kind: "available", info: NEWER });
  });

  it("remembers the automatic setting, and holds the quiet look while it is off", async () => {
    const check = vi.fn(async () => NEWER);
    const checks = checksWith(fakeApi(NEWER, { check }));
    checks.setAutomatic(false);
    const stop = checks.start();
    await vi.waitFor(() => expect(checks.store.getState().supported).toBe(true));
    stop();
    expect(check).not.toHaveBeenCalled();
    // A later run of the app reads it back.
    expect(createUpdateChecks({ api: fakeApi(null), settle: async () => true }).store.getState().automatic).toBe(false);
  });
});

describe("installing an update", () => {
  it("settles the project, then shows the download and the install", async () => {
    const steps: UpdateProgress[] = [
      { kind: "downloading", downloaded: 5, total: 10 },
      { kind: "downloading", downloaded: 10, total: 10 },
      { kind: "installing" },
    ];
    const seen: string[] = [];
    const settle = vi.fn(async () => true);
    const checks = checksWith(
      fakeApi(NEWER, {
        install: async (onProgress) => {
          for (const s of steps) {
            onProgress(s);
            seen.push(JSON.stringify(checks.store.getState().status));
          }
        },
      }),
      settle,
    );
    await checks.check(true);
    await checks.install();
    expect(settle).toHaveBeenCalled();
    expect(seen.map((s) => (JSON.parse(s) as { kind: string; fraction?: number }).fraction ?? null)).toEqual([
      0.5,
      1,
      null,
    ]);
    expect(checks.store.getState().status).toMatchObject({ kind: "installing" });
  });

  it("leaves the offer up when the project is not settled, and reports a failed install", async () => {
    const install = vi.fn(async () => {});
    const refused = checksWith(fakeApi(NEWER, { install }), async () => false);
    await refused.check(true);
    await refused.install();
    expect(install).not.toHaveBeenCalled();
    expect(refused.store.getState().status).toMatchObject({ kind: "available" });

    const failing = checksWith(fakeApi(NEWER, { install: () => Promise.reject(new Error("No room")) }));
    await failing.check(true);
    await failing.install();
    expect(failing.store.getState().status).toMatchObject({
      kind: "error",
      message: expect.stringContaining("No room"),
      info: NEWER,
    });
  });
});
