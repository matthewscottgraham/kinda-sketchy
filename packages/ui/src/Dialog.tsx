import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  title: string;
  /** Leave out the closing button when the dialog has buttons of its own. Escape still closes it. */
  buttons?: ReactNode;
  /** Room for two columns, such as a list beside what it shows. */
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A window over the app. The browser's own dialog keeps focus inside, closes on Escape and gives focus back.
 * Focus starts on the element marked data-autofocus, or the Done button.
 */
export function Dialog({ title, buttons, wide, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`dialog${wide ? " two-column" : ""}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          {!buttons && <button onClick={onClose}>Done</button>}
        </header>
        {children}
        {buttons && <footer>{buttons}</footer>}
      </div>
    </dialog>
  );
}
