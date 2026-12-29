import { useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SHOWCASE_SLIDES, TRANSITION_MODES } from './data';
import { HalftoneEngine } from './HalftoneEngine';
import { MatrixBackdrop } from './MatrixBackdrop';
import PixelMonogram from './PixelMonogram';

gsap.registerPlugin(ScrollTrigger);

// Mirrored optical calibration tick ruler: | ' ' ' | ' ' ' |
const CalibrationRuler = ({ className = '' }) => (
  <div
    className={`flex items-start justify-between w-40 sm:w-52 md:w-64 pointer-events-none select-none ${className}`}
    aria-hidden="true"
  >
    {Array.from({ length: 9 }).map((_, i) => {
      const major = i === 0 || i === 4 || i === 8;
      return (
        <span
          key={i}
          className={`w-[1px] ${major ? 'h-3 bg-white/80' : 'h-1.5 bg-white/40'}`}
        />
      );
    })}
  </div>
);

// Compact 16x3 telemetry dot matrix in upper-right quadrant
const TelemetryDots = () => (
  <div className="hidden sm:grid grid-cols-16 gap-[3.5px] pointer-events-none select-none" aria-hidden="true">
    {Array.from({ length: 48 }).map((_, i) => {
      const col = i % 16;
      const row = Math.floor(i / 16);
      const fade = col > 11 ? 0.22 : 0.72 - col * 0.022;
      const isAccent = (col === 2 && row === 1) || (col === 10 && row === 0) || (col === 13 && row === 2);
      return (
        <span
          key={i}
          className="w-[2px] h-[2px] rounded-full"
          style={{
            backgroundColor: isAccent ? '#ef4444' : '#ffffff',
            opacity: isAccent ? 0.95 : fade,
          }}
        />
      );
    })}
  </div>
);

export default function LusionShowcase() {
  const sectionRef = useRef(null);
  const matrixCanvasRef = useRef(null);
  const glCanvasRef = useRef(null);

  const engineRef = useRef(null);
  const matrixRef = useRef(null);
  const progressBarRef = useRef(null);

  const [mode, setMode] = useState('auto'); // 'morph' | 'auto' | 'scroll' — AUTO slideshow default
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [webglError, setWebglError] = useState(false);

  const [reducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [isMobile] = useState(
    () => typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768)
  );

  // Mutable animation state inside refs (zero React re-renders per frame!)
  const animState = useRef({
    mode: 'morph',
    fromIdx: 0,
    toIdx: 0,
    transProgress: 1,
    transActive: false,
    autoTimer: 0,
    isPaused: false,
    isVisible: false,
    burst: 0,
  });

  const activeSlide = SHOWCASE_SLIDES[activeIdx];

  useEffect(() => {
    animState.current.isPaused = isPaused;
  }, [isPaused]);

  const triggerSlide = useCallback((nextIndex) => {
    const len = SHOWCASE_SLIDES.length;
    const target = ((nextIndex % len) + len) % len;
    const st = animState.current;
    if (target === st.toIdx && st.transActive) return;

    const from = st.toIdx;
    st.fromIdx = from;
    st.toIdx = target;
    st.autoTimer = 0;
    setActiveIdx(target);

    // If OS reduced-motion is ON, swap immediately and render right away so WebGL never stays frozen!
    if (reducedMotion) {
      st.fromIdx = target;
      st.transProgress = 0;
      st.transActive = false;
      st.burst = 0;
      engineRef.current?.setPair(target, target, 0);
      engineRef.current?.render(0);
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${((target + 1) / len).toFixed(4)})`;
      }
      return;
    }

    st.transProgress = 0;
    st.transActive = true;
    st.burst = 0.85;
    engineRef.current?.setPair(from, target, 0);
    engineRef.current?.render(0);
  }, [reducedMotion]);

  // Switch between the 3 testable modes (MORPH / AUTO / SCROLL)
  useEffect(() => {
    const st = animState.current;
    st.mode = mode;
    st.autoTimer = 0;
    const shaderIdx = mode === 'morph' ? 0 : mode === 'auto' ? 1 : 2;
    engineRef.current?.setMode(shaderIdx);

    if (mode !== 'scroll') {
      st.fromIdx = st.toIdx;
      st.transProgress = 1;
      st.transActive = false;
      engineRef.current?.setPair(st.toIdx, st.toIdx, 0);
      ScrollTrigger.refresh();
      return;
    }

    const el = sectionRef.current;
    if (!el) return;

    const trigger = ScrollTrigger.create({
      trigger: el,
      start: 'top top',
      end: '+=2200',
      pin: true,
      scrub: 0.3,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        const p = self.progress;
        const segments = SHOWCASE_SLIDES.length - 1;
        const scaled = p * segments;
        const idxA = Math.min(segments - 1, Math.floor(scaled));
        const idxB = Math.min(SHOWCASE_SLIDES.length - 1, idxA + 1);
        const localT = scaled - idxA;

        st.fromIdx = idxA;
        st.toIdx = localT > 0.5 ? idxB : idxA;
        st.burst = Math.sin(localT * Math.PI) * 0.55;

        engineRef.current?.setPair(idxA, idxB, localT);

        const displayIdx = Math.round(scaled);
        setActiveIdx((prev) => (prev === displayIdx ? prev : displayIdx));

        if (progressBarRef.current) {
          progressBarRef.current.style.transform = `scaleX(${Math.max(0.06, p).toFixed(4)})`;
        }
        if (reducedMotion) {
          engineRef.current?.render(0);
        }
      },
    });

    const t = setTimeout(() => ScrollTrigger.refresh(), 120);

    return () => {
      clearTimeout(t);
      trigger.kill();
      ScrollTrigger.refresh();
    };
  }, [mode, reducedMotion]);

  // Keyboard ← / → navigation in MORPH & AUTO modes
  useEffect(() => {
    const onKey = (e) => {
      if (!animState.current.isVisible || animState.current.mode === 'scroll') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerSlide(animState.current.toIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerSlide(animState.current.toIdx - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [triggerSlide]);

  // Initialize Three.js HalftoneEngine + MatrixBackdrop + RAF lifecycle
  useEffect(() => {
    const section = sectionRef.current;
    const glCanvas = glCanvasRef.current;
    const matrixCanvas = matrixCanvasRef.current;
    if (!section || !glCanvas || !matrixCanvas) return;

    let engine;
    try {
      engine = new HalftoneEngine(glCanvas, SHOWCASE_SLIDES, { isMobile, reducedMotion });
      engineRef.current = engine;
    } catch {
      queueMicrotask(() => setWebglError(true));
      return;
    }

    const matrix = new MatrixBackdrop(matrixCanvas, isMobile);
    matrixRef.current = matrix;

    let dead = false;
    let raf = 0;
    let lastTime = 0;

    const resize = () => {
      if (dead) return;
      const w = section.clientWidth;
      const h = section.clientHeight;
      engine.resize(w, h);
      matrix.resize(w, h);
      if (reducedMotion && engine.ready) {
        engine.render(0);
        matrix.render(0, 0);
      }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(section);
    resize();

    engine
      .init()
      .then(() => {
        if (dead) return;
        const m = animState.current.mode;
        engine.setMode(m === 'morph' ? 0 : m === 'auto' ? 1 : 2);
        setIsReady(true);
        resize();
        engine.render(0);
        matrix.render(0, 0);
        ScrollTrigger.refresh();
      })
      .catch(() => {
        if (!dead) setWebglError(true);
      });

    const AUTO_HOLD_SEC = 4.6;
    const TRANS_DURATION = 1.05;

    const tick = (now) => {
      if (dead || !animState.current.isVisible) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);

      const dt = Math.min(0.05, Math.max(0.001, (now - (lastTime || now)) / 1000));
      lastTime = now;
      const st = animState.current;

      if (st.mode !== 'scroll') {
        st.burst = Math.max(0, st.burst - dt * 1.1);
      }

      if (st.mode !== 'scroll' && st.transActive) {
        st.transProgress = Math.min(1, st.transProgress + dt / TRANS_DURATION);
        engine.setPair(st.fromIdx, st.toIdx, st.transProgress);
        if (st.transProgress >= 1) {
          st.transActive = false;
          st.fromIdx = st.toIdx;
          engine.setPair(st.toIdx, st.toIdx, 0);
        }
      }

      if (st.mode === 'auto' && !st.isPaused && !st.transActive && !reducedMotion) {
        st.autoTimer += dt;
        const pct = Math.min(1, st.autoTimer / AUTO_HOLD_SEC);
        if (progressBarRef.current) {
          progressBarRef.current.style.transform = `scaleX(${Math.max(0.02, pct).toFixed(4)})`;
        }
        if (st.autoTimer >= AUTO_HOLD_SEC) {
          triggerSlide(st.toIdx + 1);
        }
      } else if (st.mode === 'morph' && progressBarRef.current) {
        const pct = (st.toIdx + 1) / SHOWCASE_SLIDES.length;
        progressBarRef.current.style.transform = `scaleX(${pct.toFixed(4)})`;
      }

      engine.setBurst(st.burst);
      engine.render(dt);
      if (!reducedMotion) {
        matrix.render(dt * 60, st.burst);
      }
    };

    const startLoop = () => {
      if (raf || dead || reducedMotion) return;
      lastTime = 0;
      raf = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        animState.current.isVisible = entry.isIntersecting;
        if (entry.isIntersecting) {
          if (reducedMotion) {
            engine.render(0);
            matrix.render(0, 0);
          } else {
            startLoop();
          }
        }
      },
      { threshold: 0.05 }
    );
    io.observe(section);

    // Ensure initial visibility is picked up immediately even after lazy mount
    const rect0 = section.getBoundingClientRect();
    if (rect0.top < window.innerHeight && rect0.bottom > 0) {
      animState.current.isVisible = true;
      if (!reducedMotion) startLoop();
    }

    // Subtle unified cursor parallax
    const onMove = (e) => {
      const rect = section.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      engine.setMouse(
        Math.max(-1, Math.min(1, nx)),
        Math.max(-1, Math.min(1, ny))
      );
      matrix.setMouse(Math.max(-1, Math.min(1, nx)), Math.max(-1, Math.min(1, ny)));
    };
    window.addEventListener('mousemove', onMove, { passive: true });

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('mousemove', onMove);
      engine.dispose();
      engineRef.current = null;
      matrixRef.current = null;
    };
  }, [isMobile, reducedMotion, triggerSlide]);

  return (
    <section
      ref={sectionRef}
      id="craft"
      className="relative w-full h-screen min-h-[640px] max-h-[1080px] bg-black overflow-hidden z-40 border-t border-zinc-900 select-none"
      aria-label="Interactive developer portrait showcase"
    >
      {/* Subtle Crimson-Tinted Ambient Depth Bloom */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, rgba(185,28,28,0.11) 0%, rgba(10,2,4,0.5) 45%, #000000 82%)',
        }}
      />

      {/* LAYER 1: Upward Dense Vertical Matrix Streams */}
      <canvas
        ref={matrixCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-0 opacity-95"
      />

      {/* LAYER 2: Three.js WebGL Hybrid Halftone Portrait + 3D Mountain Isoline Terrain */}
      {!webglError ? (
        <canvas
          ref={glCanvasRef}
          className={`absolute inset-0 w-full h-full pointer-events-none z-10 transition-opacity duration-700 ${
            isReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : (
        <img
          src={activeSlide.portrait}
          alt={activeSlide.name}
          className="absolute inset-0 m-auto h-[72vh] object-contain opacity-85 mix-blend-lighten z-10 pointer-events-none"
        />
      )}

      {/* Subtle Outer Edge Vignette */}
      <div className="absolute inset-0 pointer-events-none z-20 bg-[radial-gradient(ellipse_at_center,transparent_50%,rgba(0,0,0,0.78)_100%)]" />

      {/* ═══════════════════ LUSION PRECISION HUD LAYER ═══════════════════ */}
      <div className="relative z-30 w-full h-full px-6 sm:px-10 md:px-14 pt-20 sm:pt-24 pb-7 sm:pb-9 flex flex-col justify-between pointer-events-none">

        {/* TOP BAR: [[ 001 ]] + discrete mode toggle | clean Calibration Ruler | Dots + C R A F T */}
        <div className="flex items-start justify-between gap-4">
          {/* Top-Left Index Counter + subtle Mode Test Switcher tucked cleanly on left */}
          <div className="flex flex-col gap-3 shrink-0">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.24em] text-zinc-200 tabular-nums">
              <span className="text-zinc-500">[[</span>
              <span className="px-2 text-white font-semibold">{activeSlide.id}</span>
              <span className="text-zinc-500">]]</span>
            </div>

            {/* Discreet 3-version test bar (does NOT crowd the forehead ruler!) */}
            <div className="flex items-center gap-1 p-0.5 rounded-full bg-zinc-950/75 border border-zinc-800/80 backdrop-blur-md pointer-events-auto w-fit">
              {TRANSITION_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`font-mono text-[8.5px] tracking-[0.14em] px-2.5 py-1 rounded-full transition-all cursor-none ${
                    mode === m.id
                      ? 'bg-red-600 text-white shadow-[0_0_10px_rgba(220,38,38,0.5)]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Top-Center Optical Calibration Ruler — completely clean & unobstructed! */}
          <div className="hidden lg:flex justify-center pt-1">
            <CalibrationRuler />
          </div>

          {/* Top-Right Telemetry Dot Matrix + Spaced Heading */}
          <div className="flex items-center gap-6 sm:gap-10 shrink-0">
            <TelemetryDots />
            <h2 className="font-sans text-2xl sm:text-4xl md:text-5xl font-light text-white tracking-[0.52em] uppercase leading-none -mr-[0.52em]">
              CRAFT
            </h2>
          </div>
        </div>

        {/* EXACT VERTICAL MIDLINE: 5 Thin Crisp '+' Crosshair Markers */}
        <div
          className="absolute inset-x-6 sm:inset-x-10 md:inset-x-14 top-1/2 -translate-y-1/2 flex items-center justify-between pointer-events-none"
          aria-hidden="true"
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <span key={i} className="font-mono text-sm leading-none text-white/50">
              +
            </span>
          ))}
        </div>

        {/* BOTTOM BAR: Name/Role/Progress | Clean Bottom Ruler | Bold Monogram + Blurb */}
        <div className="relative flex flex-col md:flex-row md:items-end justify-between gap-6">
          {/* Bottom-Left Identity + Progress Bar + Controls */}
          <div className="w-full md:w-64 shrink-0 pointer-events-auto">
            <div className="flex items-center gap-2.5 mb-1">
              <span className="grid grid-cols-2 gap-[2px]" aria-hidden="true">
                <span className="w-[3px] h-[3px] bg-white" />
                <span className="w-[3px] h-[3px] bg-white" />
                <span className="w-[3px] h-[3px] bg-white" />
                <span className="w-[3px] h-[3px] bg-red-500" />
              </span>
              <span className="text-sm sm:text-[15px] font-medium text-white tracking-wide">
                {activeSlide.name}
              </span>
            </div>

            <p className="font-mono text-[9px] tracking-[0.18em] text-zinc-400 uppercase mb-3.5">
              {activeSlide.role}
            </p>

            {/* Thin 2px horizontal progress bar */}
            <div className="w-full h-[2px] bg-white/15 overflow-hidden mb-3">
              <div
                ref={progressBarRef}
                className="w-full h-full bg-white origin-left transition-transform duration-150"
                style={{ transform: `scaleX(${(activeIdx + 1) / SHOWCASE_SLIDES.length})` }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[9.5px] tracking-widest">
              {mode !== 'scroll' ? (
                <>
                  <button
                    type="button"
                    onClick={() => triggerSlide(activeIdx - 1)}
                    className="px-2.5 py-1 rounded border border-zinc-800 hover:border-red-600/70 text-zinc-300 hover:text-white bg-zinc-950/75 transition-colors cursor-none"
                    aria-label="Previous portrait"
                  >
                    ← PREV
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerSlide(activeIdx + 1)}
                    className="px-2.5 py-1 rounded border border-zinc-800 hover:border-red-600/70 text-zinc-300 hover:text-white bg-zinc-950/75 transition-colors cursor-none"
                    aria-label="Next portrait"
                  >
                    NEXT →
                  </button>
                  <div className="flex items-center gap-1 ml-1">
                    {SHOWCASE_SLIDES.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => triggerSlide(idx)}
                        aria-label={`Show portrait ${s.id}`}
                        className={`px-1.5 py-0.5 rounded text-[9px] border transition-colors cursor-none ${
                          activeIdx === idx
                            ? 'border-red-600 text-white bg-red-950/40'
                            : 'border-zinc-800 text-zinc-500 hover:text-zinc-200 bg-zinc-950/60'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    ))}
                  </div>
                  {mode === 'auto' && (
                    <button
                      type="button"
                      onClick={() => setIsPaused((p) => !p)}
                      className={`px-2.5 py-1 rounded border transition-colors cursor-none ${
                        isPaused
                          ? 'border-red-600 text-red-400 bg-red-950/30'
                          : 'border-zinc-800 text-zinc-400 hover:text-white bg-zinc-950/75'
                      }`}
                    >
                      {isPaused ? 'PLAY' : 'PAUSE'}
                    </button>
                  )}
                </>
              ) : (
                <span className="text-[9px] text-zinc-400 tracking-[0.18em] uppercase">
                  ↓ SCROLL ({activeIdx + 1}/{SHOWCASE_SLIDES.length})
                </span>
              )}
            </div>
          </div>

          {/* Bottom-Center Calibration Ruler — clean & zero overlapping text! */}
          <div className="hidden lg:flex absolute left-1/2 -translate-x-1/2 bottom-1 pointer-events-none">
            <CalibrationRuler className="rotate-180" />
          </div>

          {/* Bottom-Right Bold Pixel Monogram + Editorial Blurb */}
          <div className="flex items-end gap-5 sm:gap-8 max-w-md md:max-w-xl self-end">
            <div className="hidden sm:block shrink-0 -mb-1">
              <PixelMonogram letter={activeSlide.monogram} slideKey={activeIdx} />
            </div>
            <p className="text-[11px] sm:text-[12px] text-zinc-200/90 leading-relaxed max-w-[260px]">
              {activeSlide.description}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
