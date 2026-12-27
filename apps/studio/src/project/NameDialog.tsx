import { Dialog } from "@kinda-sketchy/ui";
import { useState } from "react";

export function NameDialog({
  title,
  name,
  action = "Rename",
  onSave,
  onClose,
}: {
  title: string;
  name: string;
  /** What the button says. */
  action?: string;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(name);
  const ready = value.trim() !== "";
  const save = () => {
    if (!ready) return;
    onSave(value.trim());
    onClose();
  };
  return (
    <Dialog
      title={title}
      onClose={onClose}
      buttons={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!ready} onClick={save}>
            {action}
          </button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), save())}>
        <input
          type="text"
          className="wide"
          aria-label="Name"
          data-autofocus
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setValue(e.target.value)}
        />
      </form>
    </Dialog>
  );
}
