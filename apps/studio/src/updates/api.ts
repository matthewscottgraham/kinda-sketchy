// Where updates come from. In the app the Rust side does the work (src-tauri/src/updates.rs);
// in a browser, and in tests, there are none.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  /** The release notes as Markdown, or null where the release has none. */
  notes: string | null;
}

export type UpdateProgress = { kind: "downloading"; downloaded: number; total: number | null } | { kind: "installing" };

export interface Updates {
  /** Whether this build can update itself. False in a browser, and in a build made with no update key. */
  supported(): Promise<boolean>;
  /** A newer version, or null when this one is the latest. Rejects with a message if the look fails. */
  check(): Promise<UpdateInfo | null>;
  /** Download, check and install what the last look found, then restart. Only returns if it could not. */
  install(onProgress: (p: UpdateProgress) => void): Promise<void>;
}

const tauriUpdates: Updates = {
  supported: () => invoke<boolean>("update_support"),
  check: () => invoke<UpdateInfo | null>("check_update"),
  install: (onProgress) => {
    const progress = new Channel<UpdateProgress>();
    progress.onmessage = onProgress;
    return invoke<void>("install_update", { progress });
  },
};

export const noUpdates: Updates = {
  supported: async () => false,
  check: async () => null,
  install: async () => {
    throw new Error("This version cannot update itself.");
  },
};

export const updates: Updates = isTauri() ? tauriUpdates : noUpdates;
