import { useState } from "react";

/** A button for something that is asked for once: it then says that it was. It stays in place,
 *  so the keyboard does not lose its spot. */
export function Once({ label, done, className, idle }: { label: string; done: string; className: string; idle: string }) {
  const [asked, setAsked] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-disabled={asked}
        onClick={() => setAsked(true)}
        // Both texts lie in one cell, so that the button keeps the width of the longer one and nothing moves.
        className={`inline-grid items-center text-center min-h-11 rounded-lg font-semibold ${className} ${asked ? "text-ink" : idle}`}
        style={{ fontSize: 12 }}
      >
        <span aria-hidden={asked} className={`col-start-1 row-start-1 ${asked ? "invisible" : ""}`}>{label}</span>
        <span aria-hidden={!asked} className={`col-start-1 row-start-1 ${asked ? "" : "invisible"}`}>{done}</span>
      </button>
      <span role="status" className="sr-only">{asked ? done : ""}</span>
    </>
  );
}
