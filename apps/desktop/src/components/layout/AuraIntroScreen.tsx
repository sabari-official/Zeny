import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Inbox, ListChecks, MailCheck, RefreshCw } from "lucide-react";
import { secureFetch } from "../../services/apiClient";

interface AuraIntroScreenProps {
  onComplete: () => void;
}

const TOUR_STEPS = [
  {
    title: "Start with what matters",
    description: "Urgent and important messages are easy to find, so you can focus your time.",
    icon: MailCheck,
  },
  {
    title: "Keep track of replies",
    description: "See follow-ups and reminders alongside your messages.",
    icon: ListChecks,
  },
  {
    title: "Bring your Gmail together",
    description: "View the Gmail accounts you connect in one organized inbox.",
    icon: Inbox,
  },
];

export const AuraIntroScreen: React.FC<AuraIntroScreenProps> = ({ onComplete }) => {
  const [ready, setReady] = useState(false);
  const [startupIssue, setStartupIssue] = useState(false);
  const [isCheckingAgain, setIsCheckingAgain] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    let active = true;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    setReady(false);
    setStartupIssue(false);
    setIsCheckingAgain(attempt > 0);

    const timeoutTimer = setTimeout(() => {
      if (active) {
        setStartupIssue(true);
        setIsCheckingAgain(false);
      }
    }, 15000);

    const checkReady = async () => {
      try {
        const result = await secureFetch<{ ready: boolean }>("/ready");
        if (!active) return;
        if (result.ok && result.data?.ready) {
          setReady(true);
          setStartupIssue(false);
          setIsCheckingAgain(false);
          clearTimeout(timeoutTimer);
          return;
        }
      } catch {
        // Keep the welcome screen open while the local app finishes starting.
      }

      if (active) pollTimer = setTimeout(checkReady, 900);
    };

    void checkReady();

    return () => {
      active = false;
      if (pollTimer) clearTimeout(pollTimer);
      clearTimeout(timeoutTimer);
    };
  }, [attempt]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || (event.key === "Enter" && ready)) {
        event.preventDefault();
        onCompleteRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [ready]);

  const retryStartup = () => {
    setIsCheckingAgain(true);
    setAttempt((current) => current + 1);
  };

  const activeTour = tourStep === null ? null : TOUR_STEPS[tourStep];
  const TourIcon = activeTour?.icon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background px-5 py-8 text-foreground"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-primary" />
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-border bg-card shadow-elevation-3 md:grid-cols-[1.05fr_0.95fr]">
        <section className="flex flex-col justify-between gap-10 p-7 sm:p-10">
          <div>
            <div className="mb-10 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-background p-2">
                <img src="/zeny-icon.png" alt="" className="h-full w-full object-contain" />
              </div>
              <div>
                <p className="text-sm font-bold tracking-wide">ZENY</p>
                <p className="text-xs text-muted-foreground">Your email, in order</p>
              </div>
            </div>

            <p className="mb-3 text-sm font-semibold text-primary">A fresh start for your inbox</p>
            <h1 id="welcome-title" className="max-w-lg text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Good to see you.
              <span className="mt-1 block text-muted-foreground">Let’s make room for what matters.</span>
            </h1>
            <p className="mt-5 max-w-md text-sm leading-6 text-muted-foreground">
              Bring messages, important updates, and follow-ups into one calm place.
            </p>
          </div>

          {activeTour && TourIcon ? (
            <div key={tourStep} className="rounded-2xl border border-border bg-background p-5 animate-kinetic-fade" aria-live="polite">
              <div className="mb-5 flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">A quick look · {tourStep! + 1} of {TOUR_STEPS.length}</span>
                <button type="button" onClick={() => setTourStep(null)} className="text-xs font-semibold text-muted-foreground hover:text-foreground">
                  Close tour
                </button>
              </div>
              <div className="flex gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <TourIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold">{activeTour.title}</h2>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">{activeTour.description}</p>
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setTourStep((current) => Math.max(0, (current ?? 0) - 1))}
                  disabled={tourStep === 0}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back
                </button>
                {tourStep! < TOUR_STEPS.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setTourStep((current) => Math.min(TOUR_STEPS.length - 1, (current ?? 0) + 1))}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    Next <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button type="button" onClick={() => setTourStep(null)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-foreground hover:bg-muted">
                    Finish tour
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onComplete}
                  disabled={!ready && !startupIssue}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
                >
                  {ready ? "Open my inbox" : startupIssue ? "Open anyway" : "Getting Zeny ready…"}
                  {ready ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
                </button>
                <button
                  type="button"
                  onClick={() => setTourStep(0)}
                  className="min-h-11 rounded-xl border border-border px-4 py-3 text-sm font-semibold hover:bg-muted"
                >
                  Take a quick look
                </button>
              </div>

              <div className="mt-6 min-h-12" aria-live="polite">
                {ready ? (
                  <p className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <Check className="h-4 w-4" aria-hidden="true" /> Your inbox is ready.
                  </p>
                ) : startupIssue ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-amber-800 dark:text-amber-200" role="alert">
                    <span>Zeny is taking longer than expected to start.</span>
                    <button type="button" onClick={retryStartup} disabled={isCheckingAgain} className="inline-flex items-center gap-1 font-semibold underline disabled:opacity-50">
                      <RefreshCw className={`h-3.5 w-3.5 ${isCheckingAgain ? "animate-spin" : ""}`} aria-hidden="true" />
                      {isCheckingAgain ? "Checking…" : "Try again"}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Getting your email ready. This usually takes a moment.</p>
                )}
              </div>
            </div>
          )}
        </section>

        <aside className="flex flex-col justify-between border-t border-border bg-background p-7 sm:p-10 md:border-l md:border-t-0">
          <div>
            <div className="relative mb-7 overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-elevation-1">
              <div className="absolute -right-9 -top-12 h-32 w-32 rounded-full bg-primary/10 blur-2xl" aria-hidden="true" />
              <div className="relative flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">Your day, at a glance</p>
                  <p className="mt-1 text-xs text-muted-foreground">A calmer way to keep up.</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <MailCheck className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <div className="relative mt-4 rounded-xl border border-border bg-background p-3 animate-kinetic-fade">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold">A message that matters</span>
                  <span className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">Important</span>
                </div>
                <div className="mt-3 h-2 w-4/5 rounded-full bg-muted" />
                <div className="mt-2 h-2 w-3/5 rounded-full bg-muted" />
              </div>
            </div>

            <p className="text-sm font-semibold">A little less noise.</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Everything you need, close at hand.</p>

            <div className="mt-7 space-y-3">
              {[
                { icon: MailCheck, title: "Important messages", text: "See what needs your attention." },
                { icon: ListChecks, title: "Replies and reminders", text: "Keep the next steps in view." },
                { icon: Inbox, title: "Your connected accounts", text: "Move between your Gmail accounts easily." },
              ].map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 border-t border-border pt-4 text-xs text-muted-foreground">
            Press <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-medium text-foreground">Enter</kbd> to open when ready
            <span className="px-2">·</span>
            <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-medium text-foreground">Esc</kbd> to continue
          </div>
        </aside>
      </div>
    </div>
  );
};
