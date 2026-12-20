import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
export function Brand() {
  return (
    <div className="entry-brand">
      <span aria-hidden="true" />
      ProBu
    </div>
  );
}
const events = [
  [
    "MP",
    "DEC 12 · 10:48",
    "Maya",
    "made this task from a message",
    <i>“Sign-in done before the Thursday freeze.”</i>,
  ],
  [
    "✧",
    "DEC 14 · 16:02",
    "Codex",
    "claimed it and read the docs",
    <>
      <code>API Documentation.md</code> <code>Decision: Refresh tokens</code>
    </>,
  ],
  [
    "✧",
    "DEC 14 · 17:50",
    "Codex",
    <>
      posted progress in <mark>#backend</mark>
    </>,
    <>
      <progress max="5" value="3" aria-label="Subtasks" /> 3 of 5 subtasks
    </>,
  ],
  [
    "RK",
    "DEC 15 · 14:31",
    "Rae",
    "merged the callback and token exchange",
    <code>PR #428 · Merged</code>,
  ],
  [
    "✧",
    "DEC 15 · 21:28",
    "Claude Code",
    "picked up session handling",
    "Read Codex’s notes and carried on",
  ],
  ["VG", "DEC 16 · 09:12", "Vira", "moved it to In review", null],
  ["NC", "● NOW", "Nora", "is reviewing", null],
] as const;
function Activity() {
  return (
    <section className="entry-sheet auth-activity">
      <header>
        FICTIONAL EXAMPLE · WE-108 · IMPLEMENT OAUTH SIGN-IN{" "}
        <span>
          {["MP", "RK", "✧"].map((symbol) => (
            <b key={symbol}>{symbol}</b>
          ))}{" "}
          <mark>IN REVIEW</mark>
        </span>
      </header>
      <ol>
        {events.map(([symbol, time, name, action, details]) => (
          <li key={time}>
            <span className="entry-avatar">{symbol}</span>
            <small>{time}</small>
            <div>
              <strong>{name}</strong> {symbol === "✧" && <code>AGENT</code>}{" "}
              {action}
            </div>
            <div>{details}</div>
            {name === "Claude Code" && <em>↜ no re-explaining needed</em>}
          </li>
        ))}
      </ol>
    </section>
  );
}
export function AuthLayout({
  children,
  illustration,
}: {
  children: ReactNode;
  illustration?: ReactNode;
}) {
  return (
    <main
      className={
        illustration
          ? "entry auth-layout auth-layout-refinement"
          : "entry auth-layout"
      }
    >
      <section className="entry-card">
        <Brand />
        {children}
      </section>
      <aside>
        <small>PROJECT BUDDY</small>
        <h2>
          Your team and AI. <br />
          <mark>On the same page.</mark>
        </h2>
        <p>
          One workspace for your chats, tasks, documents, diagrams and AI coding
          agents.
        </p>
        {illustration ? (
          <div className="auth-illustration-wide">{illustration}</div>
        ) : (
          <Activity />
        )}
      </aside>
      {illustration && (
        <div className="auth-illustration-mobile">{illustration}</div>
      )}
    </main>
  );
}
export function AgentNote() {
  return (
    <p className="agent-note">
      <Icon name="sparkles" size={16} />
      Coding agents don’t sign in here. They connect to a project with their own
      credentials.
    </p>
  );
}
