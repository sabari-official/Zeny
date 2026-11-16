import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { secureFetch } from "../../services/apiClient";

interface AuraIntroScreenProps {
  onComplete: () => void;
}

const FRIENDLY_PHRASES = [
  "Opening your workspace...",
  "Organizing your inbox...",
  "Preparing your views...",
  "Almost ready...",
];

const MiniAnimatedCharacter: React.FC<{ isReady: boolean }> = ({ isReady }) => {
  return (
    <div className="relative flex flex-col items-center justify-center my-3 select-none">
      {/* Animated Floating Mascot */}
      <div className={`relative transition-all duration-500 ${isReady ? "zeny-happy-bounce" : "zeny-floating"}`}>

        {/* Soft Ambient Character Sparkles */}
        <div className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 animate-ping opacity-75" />
        <div className="absolute top-5 -left-2 w-1.5 h-1.5 rounded-full bg-primary animate-pulse opacity-70" />

        <svg
          width="74"
          height="74"
          viewBox="0 0 80 80"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="drop-shadow-md"
        >
          {/* Top Antenna Halo / Pulse */}
          <circle cx="40" cy="13" r="3.5" className="fill-primary animate-pulse" />
          <path
            d="M40 17V23"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="text-muted-foreground/50"
          />

          {/* Character Head & Body Shell */}
          <rect
            x="16"
            y="23"
            width="48"
            height="43"
            rx="18"
            className="fill-card stroke-border"
            strokeWidth="2"
          />

          {/* Visor Display Screen */}
          <rect
            x="22"
            y="29"
            width="36"
            height="23"
            rx="11.5"
            className="fill-slate-900 dark:fill-black"
          />

          {/* Expressive Eyes */}
          {isReady ? (
            /* Happy curved eyes on success (^_^) */
            <g className="stroke-emerald-400" strokeWidth="2.5" strokeLinecap="round">
              <path d="M28 41C30 38 32 38 34 41" />
              <path d="M46 41C48 38 50 38 52 41" />
            </g>
          ) : (
            /* Blinking Glowing Round Eyes */
            <g className="fill-cyan-400">
              <ellipse cx="31" cy="40.5" rx="3.5" ry="4.5">
                <animate
                  attributeName="ry"
                  values="4.5;4.5;0.5;4.5"
                  keyTimes="0;0.9;0.95;1"
                  dur="2.8s"
                  repeatCount="indefinite"
                />
              </ellipse>
              <ellipse cx="49" cy="40.5" rx="3.5" ry="4.5">
                <animate
                  attributeName="ry"
                  values="4.5;4.5;0.5;4.5"
                  keyTimes="0;0.9;0.95;1"
                  dur="2.8s"
                  repeatCount="indefinite"
                />
              </ellipse>
            </g>
          )}

          {/* Rosy Cheeks */}
          <circle cx="26" cy="46.5" r="2" className="fill-pink-400/40" />
          <circle cx="54" cy="46.5" r="2" className="fill-pink-400/40" />

          {/* Left Hand: Animated Wave */}
          <g className="zeny-waving-arm origin-[14px_44px]">
            <rect
              x="8"
              y="40"
              width="7.5"
              height="11"
              rx="3.75"
              className="fill-card stroke-border"
              strokeWidth="1.5"
            />
          </g>

          {/* Right Hand: Holding Mini Flying Mail Envelope */}
          <g>
            <rect
              x="64.5"
              y="41"
              width="7.5"
              height="11"
              rx="3.75"
              className="fill-card stroke-border"
              strokeWidth="1.5"
            />
            {/* Cute Mini Mail Envelope with wing fold */}
            <g transform="translate(62, 30) scale(0.72)">
              <rect
                width="18"
                height="12"
                rx="2.5"
                className="fill-primary/20 stroke-primary"
                strokeWidth="1.5"
              />
              <path
                d="M1 1L9 7L17 1"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                className="text-primary"
              />
            </g>
          </g>
        </svg>
      </div>

      {/* Floating Dynamic Shadow */}
      <div className="w-12 h-1.5 rounded-full bg-black/15 dark:bg-white/15 blur-[1px] mt-1 zeny-shadow" />
    </div>
  );
};

export const AuraIntroScreen: React.FC<AuraIntroScreenProps> = ({ onComplete }) => {
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [progress, setProgress] = useState(25);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let textTimer: ReturnType<typeof setInterval> | undefined;

    // Smoothly progress visual indicators
    textTimer = setInterval(() => {
      setPhaseIndex((prev) => {
        const next = (prev + 1) % FRIENDLY_PHRASES.length;
        setProgress((p) => Math.min(92, p + 16));
        return next;
      });
    }, 700);

    const checkReady = async () => {
      try {
        const res = await secureFetch<{ status: string }>("/health");
        if (isCancelled) return;

        if (res.ok && res.data?.status === "ok") {
          setIsReady(true);
          setProgress(100);
          if (textTimer) clearInterval(textTimer);

          // Give a brief, pleasant moment to see the happy ready character
          setTimeout(() => {
            if (!isCancelled) {
              onComplete();
            }
          }, 600);
        } else {
          pollTimer = setTimeout(checkReady, 500);
        }
      } catch {
        if (!isCancelled) {
          pollTimer = setTimeout(checkReady, 500);
        }
      }
    };

    void checkReady();

    return () => {
      isCancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
      if (textTimer) clearInterval(textTimer);
    };
  }, [onComplete]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Zeny"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background text-foreground transition-colors select-none px-6"
    >
      {/* Inline styles for the smooth character animations */}
      <style>{`
        @keyframes zenyFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        @keyframes zenyShadow {
          0%, 100% { transform: scale(1); opacity: 0.5; }
          50% { transform: scale(0.72); opacity: 0.2; }
        }
        @keyframes zenyWave {
          0%, 100% { transform: rotate(0deg); }
          25% { transform: rotate(-16deg); }
          75% { transform: rotate(14deg); }
        }
        @keyframes zenyBounce {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-10px) scale(1.05); }
        }
        .zeny-floating {
          animation: zenyFloat 2.4s ease-in-out infinite;
        }
        .zeny-shadow {
          animation: zenyShadow 2.4s ease-in-out infinite;
        }
        .zeny-waving-arm {
          animation: zenyWave 1.6s ease-in-out infinite;
        }
        .zeny-happy-bounce {
          animation: zenyBounce 0.5s ease-in-out infinite;
        }
      `}</style>

      {/* Ambient background glow radiating from behind the logo */}
      <div className="absolute w-[440px] h-[440px] bg-primary/10 rounded-full blur-3xl pointer-events-none -z-10 animate-pulse" />

      <div className="flex flex-col items-center max-w-sm w-full text-center animate-in fade-in zoom-in-95 duration-500">

        {/* Centerpiece: Glowing Radiant Logo */}
        <div className="relative mb-5 flex items-center justify-center">
          {/* Subtle outer animated ring */}
          <div className="absolute -inset-4 rounded-full bg-gradient-to-tr from-primary/25 via-blue-500/15 to-indigo-500/25 blur-xl animate-pulse" />

          {/* Logo badge */}
          <div className="relative w-28 h-28 rounded-3xl bg-card/95 backdrop-blur-md border border-border shadow-2xl flex items-center justify-center p-3 transition-transform hover:scale-105 duration-300">
            <img
              src="/zeny-icon.png"
              alt="Zeny Logo"
              className="w-22 h-22 object-contain drop-shadow-md select-none pointer-events-none"
            />
          </div>
        </div>

        {/* Brand Name & Friendly Subtitle */}
        <div className="space-y-1 mb-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground font-sans">
            Zeny
          </h1>
          <p className="text-xs font-medium text-muted-foreground tracking-wide">
            Your Personal Email Workspace
          </p>
        </div>

        {/* Mini Animated Character Loader */}
        <MiniAnimatedCharacter isReady={isReady} />

        {/* Minimalist Progress Indicator */}
        <div className="w-60 space-y-2.5 mt-2">
          {/* Sleek, thin progress bar */}
          <div className="w-full h-1 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Friendly Status Caption with Animated Bouncing Dots */}
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground h-5">
            {isReady ? (
              <span className="flex items-center gap-1.5 text-primary font-semibold animate-in fade-in duration-200">
                <Check className="w-3.5 h-3.5" />
                <span>Ready</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 transition-opacity duration-300">
                <span>{FRIENDLY_PHRASES[phaseIndex]}</span>
                <span className="inline-flex gap-0.5">
                  <span className="w-1 h-1 rounded-full bg-primary animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1 h-1 rounded-full bg-primary animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1 h-1 rounded-full bg-primary animate-bounce" />
                </span>
              </span>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
