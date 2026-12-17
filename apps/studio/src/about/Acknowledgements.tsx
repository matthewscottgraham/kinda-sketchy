import { Dialog } from "@kinda-sketchy/ui";
import { useEffect, useState } from "react";

/** The licences of everything that ships in the app, loaded only when asked for. */
export function Acknowledgements({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("Loading");
  useEffect(() => {
    import("./THIRD-PARTY-LICENCES.txt?raw").then(
      (file) => setText(file.default),
      () => setText("The licence list could not be opened."),
    );
  }, []);
  return (
    <Dialog title="Acknowledgements" onClose={onClose}>
      <p>
        Kinda Sketchy is free software under the GNU General Public License, version 3 or later. Its colours are the
        Lost Century palette by SurrealEmber. It includes the software below, each under its own licence.
      </p>
      <pre className="licences" tabIndex={0} aria-label="Licence texts">
        {text}
      </pre>
    </Dialog>
  );
}
