// Looking for a newer version: a quiet look shortly after the app opens and once a day, Check for
// Updates… on demand, and the install. UpdateNotice.tsx shows where it has got to.
import { createStore, type StoreApi } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";
import { updates as realUpdates, type UpdateInfo, type UpdateProgress, type Updates } from "./api";

export type UpdateStatus =
  | { kind: "idle" }
  | { kind: "looking" }
  | { kind: "available"; info: UpdateInfo }
  | { kind: "latest" }
  | { kind: "downloading"; info: UpdateInfo; fraction: number | null }
  | { kind: "installing"; info: UpdateInfo }
  | { kind: "error"; message: string; info: UpdateInfo | null };

export interface UpdateState {
  status: UpdateStatus;
  /** False in a browser, and in a build made with no update key. Nothing is looked for until it is known. */
  supported: boolean;
  /** Whether the app looks by itself. Off still leaves Check for Updates… working. */
  automatic: boolean;
  /** Versions put off with Later: not offered again until the app opens again or you ask. */
  later: readonly string[];
}

export interface UpdateChecks {
  store: StoreApi<UpdateState>;
  /** A look you asked for says what it found, even "up to date". A quiet one only speaks up with an update. */
  check(manual: boolean): Promise<void>;
  /** Settles the open project, then downloads, installs and restarts. */
  install(): Promise<void>;
  /** Closes the notice. Putting an offer off hides that version until the app opens again or you ask. */
  dismiss(): void;
  setAutomatic(on: boolean): void;
  /** Starts the quiet looks. Returns a function that stops them. */
  start(): () => void;
}

/** How long after the app opens the first quiet look happens, so it does not compete with starting up. */
const FIRST_LOOK_MS = 5_000;
const LOOK_EVERY_MS = 24 * 60 * 60 * 1000;
const KEY = "updates";

const isSettings = (v: unknown): v is { automatic: boolean } =>
  typeof v === "object" && v !== null && typeof (v as { automatic: unknown }).automatic === "boolean";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Options {
  api?: Updates;
  /** Settles the open project before the install, as quitting does. False means the user called it off. */
  settle: () => Promise<boolean>;
}

export function createUpdateChecks({ api = realUpdates, settle }: Options): UpdateChecks {
  const store = createStore<UpdateState>(() => ({
    status: { kind: "idle" },
    supported: false,
    automatic: loadRemembered(KEY, { automatic: true }, isSettings).automatic,
    later: [],
  }));
  const set = (status: UpdateStatus) => store.setState({ status });
  const busy = () => ["looking", "downloading", "installing"].includes(store.getState().status.kind);

  const check = async (manual: boolean) => {
    const { supported } = store.getState();
    if (!supported || busy()) return;
    if (manual) set({ kind: "looking" });
    try {
      const info = await api.check();
      if (info && (manual || !store.getState().later.includes(info.version))) set({ kind: "available", info });
      else if (manual) set({ kind: "latest" });
      else if (store.getState().status.kind === "looking") set({ kind: "idle" });
    } catch (e) {
      // A quiet look that fails says nothing: the computer may simply be offline.
      if (manual) set({ kind: "error", message: `Could not look for updates. ${said(e)}`, info: null });
      else if (store.getState().status.kind === "looking") set({ kind: "idle" });
    }
  };

  const install = async () => {
    const { status } = store.getState();
    const info = status.kind === "available" || status.kind === "error" ? status.info : null;
    if (!info || busy()) return;
    if (!(await settle())) return;
    set({ kind: "downloading", info, fraction: null });
    try {
      await api.install((p: UpdateProgress) => {
        if (p.kind === "installing") set({ kind: "installing", info });
        else set({ kind: "downloading", info, fraction: p.total ? Math.min(1, p.downloaded / p.total) : null });
      });
    } catch (e) {
      set({ kind: "error", message: `Could not install ${info.version}. ${said(e)}`, info });
    }
  };

  return {
    store,
    check,
    install,
    dismiss() {
      const { status, later } = store.getState();
      if (busy()) return;
      const version = status.kind === "available" ? status.info.version : null;
      const put = version && !later.includes(version) ? [...later, version] : later;
      store.setState({ status: { kind: "idle" }, later: put });
    },
    setAutomatic(on) {
      store.setState({ automatic: on });
      saveRemembered(KEY, { automatic: on });
    },
    start() {
      let first: ReturnType<typeof setTimeout> | undefined;
      let daily: ReturnType<typeof setInterval> | undefined;
      const quiet = () => void (store.getState().automatic && check(false));
      void api.supported().then((supported) => {
        store.setState({ supported });
        // A build that cannot update itself never looks, and neither does the interface in a browser.
        if (!supported) return;
        first = setTimeout(quiet, FIRST_LOOK_MS);
        daily = setInterval(quiet, LOOK_EVERY_MS);
      });
      return () => {
        clearTimeout(first);
        clearInterval(daily);
      };
    },
  };
}
