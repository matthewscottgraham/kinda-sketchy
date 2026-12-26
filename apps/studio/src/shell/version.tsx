// The app's version, put in when it is built from the one in apps/studio/package.json (vite.config.ts).
// Outside a build, such as in tests, there is no number to show.
const given: unknown = import.meta.env.VITE_APP_VERSION;

export const VERSION: string | null = typeof given === "string" && given ? given : null;

/** The version, shown quietly in a header. Nothing at all where there is none. */
export function VersionTag({ version = VERSION }: { version?: string | null }) {
  if (!version) return null;
  return (
    <small className="version" title={`Kinda Sketchy ${version}`}>
      {version}
    </small>
  );
}
