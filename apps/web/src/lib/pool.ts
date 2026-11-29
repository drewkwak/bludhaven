// The browser side of the shared question pool (ADR 0016): read how many questions are left and
// what a contribution buys, and run a Turnstile check when the server asks for one. Nothing here
// loads until someone asks a question, so the first view pays nothing for it.

export interface PoolStatus {
  /** Month to date, in US dollars, and the month cap that mirrors the AI Gateway spend limit. */
  month: number; today: number; questions: number; cap: number;
  /** Questions left in the shared pool, and what it started with. */
  pool: number; start: number;
  /** Dollars contributed so far. */
  contributed: number;
  /** A Stripe Payment Link; absent when contributions aren't set up on this server. */
  support?: string;
  terms: { question: number; margin: number; feePct: number; feeFixed: number };
  /** Where an example contribution goes, in dollars, and the questions it adds. */
  example: { usd: number; fee: number; site: number; questionsUsd: number; questions: number };
}

export async function loadPool(signal?: AbortSignal): Promise<PoolStatus | undefined> {
  try {
    const r = await fetch("/api/v1/ask/status", { signal });
    return r.ok ? ((await r.json()) as PoolStatus) : undefined;
  } catch {
    return undefined;
  }
}

/** Thrown by askQuestion when the server wants a Turnstile token first. */
export class ChallengeError extends Error {
  constructor(readonly sitekey: string) {
    super("A quick check that you're a person");
  }
}

interface Turnstile {
  render: (el: HTMLElement, o: { sitekey: string; appearance?: string; theme?: string; callback: (t: string) => void; "error-callback"?: () => void }) => string;
  remove: (id: string) => void;
}

let script: Promise<Turnstile> | undefined;

/** Turnstile's script, loaded once and only for a visitor the server asked to check. */
export function loadTurnstile(): Promise<Turnstile> {
  return (script ??= new Promise<Turnstile>((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => { const t = (window as { turnstile?: Turnstile }).turnstile; if (t) ok(t); else fail(new Error("Turnstile did not load")); };
    s.onerror = () => { script = undefined; fail(new Error("Turnstile did not load")); };
    document.head.appendChild(s);
  }));
}
