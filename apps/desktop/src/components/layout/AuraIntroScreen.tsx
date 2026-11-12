import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, ShieldCheck, Sparkles } from "lucide-react";

interface AuraIntroScreenProps {
  onComplete: () => void;
}

// Visual envelope particle flowing toward the central vortex
interface FlyingEnvelope {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  pitch: number;
  pitchVelocity: number;
  width: number;
  height: number;
  scale: number;
  opacity: number;
  colorType: "cyan" | "violet" | "white" | "gold";
  distanceToCenter: number;
  orbitalAngle: number;
  orbitalRadius: number;
  orbitalSpeed: number;
  trail: Array<{ x: number; y: number; alpha: number }>;
}

// Concentric energy shockwave expanding from the central envelope
interface Shockwave {
  radius: number;
  maxRadius: number;
  opacity: number;
  color: string;
  lineWidth: number;
}

export const AuraIntroScreen: React.FC<AuraIntroScreenProps> = ({ onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [progress, setProgress] = useState(0);
  const [phaseMessage, setPhaseMessage] = useState("Initializing local mailbox...");
  const [activeCategory, setActiveCategory] = useState("Local Storage");
  const [isExiting, setIsExiting] = useState(false);
  const [isCenterPulsing, setIsCenterPulsing] = useState(false);

  // Master sequence timer - snappy 1.2s local verification sequence
  useEffect(() => {
    const startTime = Date.now();
    const totalDuration = 1200;

    const timer = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const rawProgress = Math.min(100, Math.floor((elapsed / totalDuration) * 100));

      setProgress(rawProgress);

      if (rawProgress < 35) {
        setPhaseMessage("Connecting to local SQLite database...");
        setActiveCategory("Local Storage");
      } else if (rawProgress < 75) {
        setPhaseMessage("Initializing on-device intelligence engine...");
        setActiveCategory("Neural Pipeline");
      } else {
        setPhaseMessage("Local mailbox ready. Welcome to Zeny.");
        setActiveCategory("Ready to Begin");
      }

      if (rawProgress >= 100) {
        clearInterval(timer);
        setIsExiting(true);
        setTimeout(onComplete, 300);
      }
    }, 25);

    return () => clearInterval(timer);
  }, [onComplete]);

  // Fast manual skip
  const handleManualSkip = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExiting(true);
    setTimeout(onComplete, 250);
  };

  // Interactive 60fps Canvas Animation: Message Envelope Vortex & Shockwaves
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.scale(dpr, dpr);

    const mouse = {
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      targetX: window.innerWidth / 2,
      targetY: window.innerHeight / 2,
    };

    const handleMouseMove = (e: MouseEvent) => {
      mouse.targetX = e.clientX;
      mouse.targetY = e.clientY;
    };

    const handleResize = () => {
      if (!canvas) return;
      dpr = window.devicePixelRatio || 1;
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.scale(dpr, dpr);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("resize", handleResize);

    // Deep cosmic background stars
    const starCount = 120;
    const stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      radius: Math.random() * 1.5 + 0.5,
      alpha: Math.random() * 0.7 + 0.2,
      twinkleSpeed: Math.random() * 0.03 + 0.01,
      color: Math.random() > 0.5 ? "rgba(56, 189, 248," : "rgba(192, 132, 252,",
    }));

    // Flying envelopes vortex array
    const maxEnvelopes = 75;
    const envelopes: FlyingEnvelope[] = [];
    const shockwaves: Shockwave[] = [];
    let absorbedCount = 0;

    // Helper to spawn a fresh flying message envelope
    const spawnEnvelope = (forcePerimeter = false): FlyingEnvelope => {
      const screenW = window.innerWidth;
      const screenH = window.innerHeight;
      const centerX = screenW / 2;
      const centerY = screenH / 2;

      // Spawn from periphery or deep cosmic space
      const side = Math.floor(Math.random() * 4);
      let x = 0;
      let y = 0;

      const padding = 60;
      if (side === 0) {
        // Top edge
        x = Math.random() * screenW;
        y = -padding - Math.random() * 80;
      } else if (side === 1) {
        // Right edge
        x = screenW + padding + Math.random() * 80;
        y = Math.random() * screenH;
      } else if (side === 2) {
        // Bottom edge
        x = Math.random() * screenW;
        y = screenH + padding + Math.random() * 80;
      } else {
        // Left edge
        x = -padding - Math.random() * 80;
        y = Math.random() * screenH;
      }

      if (!forcePerimeter && Math.random() > 0.4) {
        // Spawn from surrounding orbital radii
        const rad = Math.min(screenW, screenH) * (0.35 + Math.random() * 0.4);
        const theta = Math.random() * Math.PI * 2;
        x = centerX + Math.cos(theta) * rad;
        y = centerY + Math.sin(theta) * rad;
      }

      const dx = centerX - x;
      const dy = centerY - y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const orbitalRadius = dist;
      const orbitalAngle = Math.atan2(dy, dx);

      const colorPalette: Array<"cyan" | "violet" | "white" | "gold"> = [
        "cyan",
        "cyan",
        "violet",
        "violet",
        "white",
        "gold",
      ];
      const colorType = colorPalette[Math.floor(Math.random() * colorPalette.length)];

      const baseWidth = Math.random() * 8 + 14; // 14px to 22px
      const baseHeight = baseWidth * 0.65;

      return {
        x,
        y,
        vx: 0,
        vy: 0,
        angle: Math.atan2(dy, dx),
        angularVelocity: (Math.random() - 0.5) * 0.04,
        pitch: Math.random() * Math.PI,
        pitchVelocity: (Math.random() - 0.5) * 0.06,
        width: baseWidth,
        height: baseHeight,
        scale: Math.random() * 0.5 + 0.6,
        opacity: Math.random() * 0.3 + 0.7,
        colorType,
        distanceToCenter: dist,
        orbitalAngle,
        orbitalRadius,
        orbitalSpeed: (Math.random() * 0.015 + 0.01) * (Math.random() > 0.5 ? 1 : -1),
        trail: [],
      };
    };

    // Pre-populate initial envelopes
    for (let i = 0; i < maxEnvelopes; i++) {
      envelopes.push(spawnEnvelope(false));
    }

    let globalTick = 0;

    const render = () => {
      globalTick++;
      const screenW = window.innerWidth;
      const screenH = window.innerHeight;
      const centerX = screenW / 2;
      const centerY = screenH / 2;

      // Smooth cursor lerp
      mouse.x += (mouse.targetX - mouse.x) * 0.06;
      mouse.y += (mouse.targetY - mouse.y) * 0.06;

      ctx.clearRect(0, 0, screenW, screenH);

      // 1. Draw Starfield
      stars.forEach((star) => {
        star.alpha += star.twinkleSpeed;
        const currentAlpha = Math.abs(Math.sin(star.alpha));
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fillStyle = `${star.color} ${currentAlpha * 0.75})`;
        ctx.fill();
      });

      // 2. Center Cosmic Gravity Well Ambient Glow
      const centerGlow = ctx.createRadialGradient(
        centerX,
        centerY,
        10,
        centerX,
        centerY,
        Math.min(screenW, screenH) * 0.38
      );
      centerGlow.addColorStop(0, "rgba(56, 189, 248, 0.16)");
      centerGlow.addColorStop(0.45, "rgba(168, 85, 247, 0.08)");
      centerGlow.addColorStop(1, "rgba(3, 7, 18, 0)");

      ctx.fillStyle = centerGlow;
      ctx.beginPath();
      ctx.arc(centerX, centerY, Math.min(screenW, screenH) * 0.38, 0, Math.PI * 2);
      ctx.fill();

      // 3. Render and Update Expanding Shockwaves
      for (let s = shockwaves.length - 1; s >= 0; s--) {
        const sw = shockwaves[s];
        sw.radius += 3.8;
        sw.opacity -= 0.022;

        if (sw.opacity <= 0 || sw.radius >= sw.maxRadius) {
          shockwaves.splice(s, 1);
          continue;
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(centerX, centerY, sw.radius, 0, Math.PI * 2);
        ctx.strokeStyle = sw.color.replace("ALPHA", String(Math.max(0, sw.opacity)));
        ctx.lineWidth = sw.lineWidth;
        ctx.stroke();
        ctx.restore();
      }

      // 4. Update and Render Flying Message Envelopes
      envelopes.forEach((env, index) => {
        // Logarithmic gravitational attraction toward center
        const dx = centerX - env.x;
        const dy = centerY - env.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        env.distanceToCenter = dist;

        // Gravitational force ramps up as it nears center
        const pull = Math.min(7.5, Math.max(1.8, (600 / (dist + 80)) * 2.2));

        // Orbital vortex spin: inward velocity + tangential spin
        const angleToCenter = Math.atan2(dy, dx);
        env.orbitalAngle += env.orbitalSpeed;

        // Cursor magnetic deflection
        const mouseDx = mouse.x - env.x;
        const mouseDy = mouse.y - env.y;
        const mouseDist = Math.sqrt(mouseDx * mouseDx + mouseDy * mouseDy);
        let deflectX = 0;
        let deflectY = 0;
        if (mouseDist < 160 && mouseDist > 5) {
          const repelFactor = (1 - mouseDist / 160) * 4;
          deflectX = -(mouseDx / mouseDist) * repelFactor;
          deflectY = -(mouseDy / mouseDist) * repelFactor;
        }

        env.vx = Math.cos(angleToCenter) * pull + Math.sin(env.orbitalAngle) * 1.4 + deflectX;
        env.vy = Math.sin(angleToCenter) * pull + Math.cos(env.orbitalAngle) * 1.4 + deflectY;

        env.x += env.vx;
        env.y += env.vy;

        // 3D flutter: rotate pitch and yaw
        env.pitch += env.pitchVelocity;
        env.angle += env.angularVelocity;

        // Maintain tail trail for motion blur streak
        if (globalTick % 2 === 0) {
          env.trail.push({ x: env.x, y: env.y, alpha: env.opacity * 0.7 });
          if (env.trail.length > 5) {
            env.trail.shift();
          }
        }

        // Render photon motion trail
        if (env.trail.length > 1) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(env.trail[0].x, env.trail[0].y);
          for (let t = 1; t < env.trail.length; t++) {
            ctx.lineTo(env.trail[t].x, env.trail[t].y);
          }
          let trailColor = "rgba(56, 189, 248,";
          if (env.colorType === "violet") trailColor = "rgba(192, 132, 252,";
          if (env.colorType === "gold") trailColor = "rgba(253, 224, 71,";
          if (env.colorType === "white") trailColor = "rgba(255, 255, 255,";

          ctx.strokeStyle = `${trailColor} 0.35)`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }

        // Absorption Event: Reached center envelope threshold
        if (dist < 48) {
          absorbedCount++;
          // Trigger center shockwave
          shockwaves.push({
            radius: 40,
            maxRadius: 160 + Math.random() * 60,
            opacity: 0.75,
            color:
              env.colorType === "violet"
                ? "rgba(192, 132, 252, ALPHA)"
                : env.colorType === "gold"
                ? "rgba(253, 224, 71, ALPHA)"
                : "rgba(56, 189, 248, ALPHA)",
            lineWidth: Math.random() * 2 + 1,
          });

          // Trigger center recoil animation periodically
          if (absorbedCount % 4 === 0) {
            setIsCenterPulsing(true);
            setTimeout(() => setIsCenterPulsing(false), 120);
          }

          // Respawn envelope from perimeter
          envelopes[index] = spawnEnvelope(true);
          return;
        }

        // Draw Individual Geometric 3D Origami Envelope
        ctx.save();
        ctx.translate(env.x, env.y);
        ctx.rotate(env.angle);

        // Perspective 3D flutter compression
        const flutterScaleY = Math.abs(Math.cos(env.pitch)) * 0.7 + 0.3;
        const currentScale = env.scale * (Math.min(1.2, dist / 240) * 0.6 + 0.4);
        ctx.scale(currentScale, currentScale * flutterScaleY);

        const w = env.width;
        const h = env.height;

        // Choose color tokens
        let strokeColor = "rgba(56, 189, 248, 0.9)";
        let fillColor = "rgba(14, 165, 233, 0.22)";
        let accentColor = "#38bdf8";

        if (env.colorType === "violet") {
          strokeColor = "rgba(192, 132, 252, 0.9)";
          fillColor = "rgba(147, 51, 234, 0.22)";
          accentColor = "#c084fc";
        } else if (env.colorType === "gold") {
          strokeColor = "rgba(253, 224, 71, 0.9)";
          fillColor = "rgba(234, 179, 8, 0.25)";
          accentColor = "#fde047";
        } else if (env.colorType === "white") {
          strokeColor = "rgba(255, 255, 255, 0.95)";
          fillColor = "rgba(255, 255, 255, 0.3)";
          accentColor = "#ffffff";
        }

        // Rectangular Envelope Body with smooth bevel
        ctx.beginPath();
        const r = 2;
        ctx.moveTo(-w / 2 + r, -h / 2);
        ctx.lineTo(w / 2 - r, -h / 2);
        ctx.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
        ctx.lineTo(w / 2, h / 2 - r);
        ctx.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
        ctx.lineTo(-w / 2 + r, h / 2);
        ctx.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
        ctx.lineTo(-w / 2, -h / 2 + r);
        ctx.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
        ctx.closePath();

        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Top V-Flap fold lines
        ctx.beginPath();
        ctx.moveTo(-w / 2, -h / 2);
        ctx.lineTo(0, h * 0.12);
        ctx.lineTo(w / 2, -h / 2);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Bottom crease lines
        ctx.beginPath();
        ctx.moveTo(-w / 2, h / 2);
        ctx.lineTo(-w * 0.16, h * 0.08);
        ctx.moveTo(w / 2, h / 2);
        ctx.lineTo(w * 0.16, h * 0.08);
        ctx.stroke();

        // Micro holographic center seal dot
        ctx.beginPath();
        ctx.arc(0, h * 0.1, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = accentColor;
        ctx.fill();

        ctx.restore();
      });

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-50 bg-[#030712] text-white flex flex-col justify-between p-6 md:p-12 select-none overflow-hidden transition-all duration-500 ease-out ${
        isExiting ? "opacity-0 scale-105 pointer-events-none filter blur-md" : "opacity-100 scale-100"
      }`}
    >
      {/* Dynamic 60fps Message Vortex Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 pointer-events-auto z-0" />

      {/* Atmospheric Spatial Vignettes */}
      <div className="absolute inset-0 bg-radial-[circle_at_center,transparent_0%,rgba(3,7,18,0.7)_100%] pointer-events-none z-1" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[720px] bg-cyan-500/10 rounded-full blur-[160px] pointer-events-none z-1" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-purple-600/10 rounded-full blur-[140px] pointer-events-none z-1" />

      {/* Top Header Row */}
      <header className="relative z-10 flex items-center justify-between text-xs tracking-widest text-[#94A3B8] font-mono">
        <div className="flex items-center gap-3">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500" />
          </span>
          <span className="text-white font-semibold tracking-wider">ZENY MAIL ENGINE</span>
          <span className="text-[#334155]">•</span>
          <span className="text-cyan-400 font-medium hidden sm:inline">COLLECTING ALL MESSAGES</span>
        </div>

        {/* Skip to inbox immediate entrance */}
        <button
          onClick={handleManualSkip}
          className="group flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 text-[#94A3B8] hover:text-white transition-all text-xs border border-white/10 backdrop-blur-md hover:border-cyan-500/40 hover:shadow-[0_0_20px_rgba(56,189,248,0.25)]"
          title="Skip intro and open mailbox"
        >
          <span>Enter Workspace</span>
          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </button>
      </header>

      {/* Centerpiece: Majestic Zeny Envelope Gateway with Gathering Streams */}
      <main className="relative z-10 flex flex-col items-center justify-center pointer-events-none my-auto">
        <div className="relative flex flex-col items-center justify-center">
          {/* Orbital Atmospheric Halo Ring */}
          <div
            className={`absolute w-[440px] h-[440px] rounded-full border border-cyan-400/20 transition-transform duration-700 pointer-events-none ${
              isCenterPulsing ? "scale-105 border-cyan-400/40" : "scale-100"
            }`}
            style={{
              background:
                "radial-gradient(circle, rgba(56,189,248,0.08) 0%, rgba(168,85,247,0.05) 50%, transparent 75%)",
            }}
          />

          {/* User's High-Resolution 3D Zeny Hero Artwork */}
          <div
            className={`relative transition-all duration-300 ease-out transform ${
              isCenterPulsing ? "scale-103 brightness-110" : "scale-100 brightness-100"
            }`}
          >
            {/* Soft Ambient Underglow */}
            <div className="absolute inset-0 bg-cyan-500/25 blur-3xl rounded-full scale-90" />

            {/* The Zeny Envelope Hero Logo */}
            <img
              src="/zeny-hero.png"
              alt="Zeny — Beyond the Inbox"
              className="relative w-[340px] md:w-[460px] max-w-[90vw] object-contain drop-shadow-[0_10px_35px_rgba(0,210,255,0.35)] select-none"
              draggable={false}
            />

            {/* Radiant Star Flare Shimmer positioned over top-right orbital star */}
            <div
              className="absolute top-[6%] right-[19%] w-8 h-8 pointer-events-none flex items-center justify-center"
              style={{
                filter: "drop-shadow(0 0 16px rgba(56, 189, 248, 0.9))",
              }}
            >
              <div className="w-2.5 h-2.5 bg-white rounded-full animate-ping opacity-80" />
              <div className="absolute w-6 h-6 border border-cyan-300/60 rotate-45 animate-spin duration-3000" />
            </div>
          </div>

          {/* Honest System Readiness Badge */}
          <div className="mt-6 flex flex-col items-center">
            {/* System Status Pill */}
            <div className="flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-slate-900/80 border border-cyan-500/30 backdrop-blur-md shadow-[0_0_25px_rgba(56,189,248,0.25)]">
              <ShieldCheck className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-mono uppercase tracking-widest text-slate-300">
                System Status:
              </span>
              <span className="text-xs md:text-sm font-bold font-mono text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-sky-200 to-purple-300">
                Local-First • On-Device Storage
              </span>
            </div>

            {/* Active Categorization Chips */}
            <div className="flex items-center gap-2 mt-3 text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white/5 border border-white/5">
                <Sparkles className="w-3 h-3 text-cyan-400" />
                <span>{activeCategory}</span>
              </span>
              <span className="text-slate-600">•</span>
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                <ShieldCheck className="w-3 h-3" />
                <span>Zero Cloud Database</span>
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Status Bar & Progress Indicator */}
      <footer className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-4 border-t border-white/[0.08] pt-5 text-xs text-[#94A3B8] font-mono">
        {/* Dynamic Status Narrative */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" />
          </div>
          <span className="text-white text-xs md:text-sm font-sans tracking-wide">{phaseMessage}</span>
        </div>

        {/* Fluid Quantum Progress Bar */}
        <div className="flex items-center gap-3 w-full md:w-80">
          <div className="flex-1 h-1.5 bg-slate-800/80 rounded-full overflow-hidden p-0.5 border border-white/5">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 via-sky-400 to-purple-500 rounded-full transition-all duration-150 ease-out shadow-[0_0_12px_rgba(56,189,248,0.7)]"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-sm font-mono font-medium text-cyan-400 shrink-0 w-11 text-right">
            {progress}%
          </span>
        </div>
      </footer>
    </div>
  );
};