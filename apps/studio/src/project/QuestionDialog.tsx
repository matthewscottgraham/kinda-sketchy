import { Dialog } from "@kinda-sketchy/ui";
import type { Question } from "./workspace";

const SHOWN = 8;

export function QuestionDialog({ question, onAnswer }: { question: Question; onAnswer: (answer: string) => void }) {
  const { title, text, files = [], choices, cancel } = question;
  return (
    <Dialog
      title={title}
      onClose={() => onAnswer(cancel)}
      buttons={choices.map((c) => (
        <button
          key={c.answer}
          className={c.primary ? "primary" : c.danger ? "danger" : undefined}
          // Enter may already be on its way when this appears, so start on the choice that changes nothing.
          data-autofocus={c.answer === cancel || undefined}
          onClick={() => onAnswer(c.answer)}
        >
          {c.label}
        </button>
      ))}
    >
      {text && <p>{text}</p>}
      {files.length > 0 && (
        <ul className="file-list">
          {files.slice(0, SHOWN).map((f) => (
            <li key={f}>{f}</li>
          ))}
          {files.length > SHOWN && <li>and {files.length - SHOWN} more</li>}
        </ul>
      )}
    </Dialog>
  );
}
