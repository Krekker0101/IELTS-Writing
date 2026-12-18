import React, { useEffect, useRef } from 'react';

interface LiquidGlassBackdropProps {
  reducedMotion?: boolean;
  highContrast?: boolean;
  reducedTransparency?: boolean;
}

type CausticColorVariant =
  | 'cerulean'
  | 'champagne'
  | 'seafoam'
  | 'coral'
  | 'prism'
  | 'pearl';

type CausticMotionVariant = 'driftA' | 'driftB' | 'driftC' | 'driftD' | 'driftE';

interface FloatingCausticSpec {
  id: string;
  positionStyle: React.CSSProperties;
  blurPx: number;
  opacity: number;
  parallaxX: number;
  parallaxY: number;
  borderRadius: string;
  variant: CausticColorVariant;
  motion: CausticMotionVariant;
  specularRim?: boolean;
}

const FLOATING_CAUSTICS: FloatingCausticSpec[] = [
  {
    id: 'caustic-prism-top-left',
    positionStyle: { top: '8%', left: '10%', width: '260px', height: '210px' },
    blurPx: 26,
    opacity: 0.34,
    parallaxX: 24,
    parallaxY: 18,
    borderRadius: '44% 56% 62% 38% / 46% 38% 62% 54%',
    variant: 'cerulean',
    motion: 'driftA',
  },
  {
    id: 'caustic-pearl-upper-center',
    positionStyle: { top: '16%', left: '46%', width: '148px', height: '148px' },
    blurPx: 8,
    opacity: 0.38,
    parallaxX: -20,
    parallaxY: 22,
    borderRadius: '54% 46% 42% 58% / 58% 44% 56% 42%',
    variant: 'pearl',
    motion: 'driftB',
    specularRim: true,
  },
  {
    id: 'caustic-coral-right-mid',
    positionStyle: { top: '28%', right: '7%', width: '290px', height: '230px' },
    blurPx: 34,
    opacity: 0.26,
    parallaxX: -26,
    parallaxY: -18,
    borderRadius: '60% 40% 52% 48% / 42% 58% 42% 58%',
    variant: 'coral',
    motion: 'driftC',
  },
  {
    id: 'caustic-seafoam-center-left',
    positionStyle: { top: '48%', left: '22%', width: '210px', height: '175px' },
    blurPx: 18,
    opacity: 0.28,
    parallaxX: 18,
    parallaxY: -22,
    borderRadius: '38% 62% 48% 52% / 56% 42% 58% 44%',
    variant: 'seafoam',
    motion: 'driftD',
  },
  {
    id: 'caustic-prism-mid-right',
    positionStyle: { top: '54%', right: '22%', width: '124px', height: '116px' },
    blurPx: 6,
    opacity: 0.32,
    parallaxX: 28,
    parallaxY: 20,
    borderRadius: '48% 52% 60% 40% / 44% 60% 40% 56%',
    variant: 'prism',
    motion: 'driftE',
    specularRim: true,
  },
  {
    id: 'caustic-champagne-lower-left',
    positionStyle: { bottom: '12%', left: '7%', width: '240px', height: '195px' },
    blurPx: 30,
    opacity: 0.29,
    parallaxX: -16,
    parallaxY: 24,
    borderRadius: '52% 48% 36% 64% / 40% 54% 46% 60%',
    variant: 'champagne',
    motion: 'driftB',
  },
  {
    id: 'caustic-pearl-lower-right',
    positionStyle: { bottom: '16%', right: '14%', width: '172px', height: '154px' },
    blurPx: 12,
    opacity: 0.34,
    parallaxX: 22,
    parallaxY: -16,
    borderRadius: '58% 42% 50% 50% / 48% 56% 44% 52%',
    variant: 'cerulean',
    motion: 'driftA',
    specularRim: true,
  },
  {
    id: 'caustic-drop-lower-center',
    positionStyle: { bottom: '28%', left: '54%', width: '92px', height: '86px' },
    blurPx: 5,
    opacity: 0.28,
    parallaxX: -24,
    parallaxY: -20,
    borderRadius: '46% 54% 56% 44% / 52% 46% 54% 48%',
    variant: 'pearl',
    motion: 'driftD',
    specularRim: true,
  },
];

/**
 * Optical Fluid Caustic Backdrop + SVG Displacement & Gooey Filters.
 * Renders multi-depth daylight fluid caustics with varied blur intensities,
 * opacities, and smooth pointer-responsive parallax behind frosted glass panels.
 */
export const LiquidGlassBackdrop: React.FC<LiquidGlassBackdropProps> = ({
  reducedMotion = false,
  highContrast = false,
  reducedTransparency = false,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const stageEl = stageRef.current;
    if (
      !stageEl ||
      highContrast ||
      reducedTransparency ||
      reducedMotion ||
      typeof window === 'undefined'
    ) {
      return;
    }

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motionQuery?.matches) return;

    let targetNx = 0;
    let targetNy = 0;
    let currentNx = 0;
    let currentNy = 0;

    let targetVx = 0.5;
    let targetVy = 0.32;
    let currentVx = 0.5;
    let currentVy = 0.32;

    let targetActive = 0;
    let currentActive = 0;
    let rafId: number | null = null;

    const applyVars = () => {
      stageEl.style.setProperty('--lg-px', currentNx.toFixed(4));
      stageEl.style.setProperty('--lg-py', currentNy.toFixed(4));
      stageEl.style.setProperty('--lg-vx', currentVx.toFixed(4));
      stageEl.style.setProperty('--lg-vy', currentVy.toFixed(4));
      stageEl.style.setProperty('--lg-ptr-active', currentActive.toFixed(3));
    };

    const tick = () => {
      const ease = 0.065;
      currentNx += (targetNx - currentNx) * ease;
      currentNy += (targetNy - currentNy) * ease;
      currentVx += (targetVx - currentVx) * ease;
      currentVy += (targetVy - currentVy) * ease;
      currentActive += (targetActive - currentActive) * 0.08;

      applyVars();

      const settled =
        Math.abs(targetNx - currentNx) < 0.001 &&
        Math.abs(targetNy - currentNy) < 0.001 &&
        Math.abs(targetVx - currentVx) < 0.001 &&
        Math.abs(targetVy - currentVy) < 0.001 &&
        Math.abs(targetActive - currentActive) < 0.005;

      if (settled) {
        currentNx = targetNx;
        currentNy = targetNy;
        currentVx = targetVx;
        currentVy = targetVy;
        currentActive = targetActive;
        applyVars();
        rafId = null;
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const vw = Math.max(window.innerWidth, 1);
      const vh = Math.max(window.innerHeight, 1);
      const vx = Math.min(Math.max(e.clientX / vw, 0), 1);
      const vy = Math.min(Math.max(e.clientY / vh, 0), 1);

      targetVx = vx;
      targetVy = vy;
      targetNx = (vx - 0.5) * 2;
      targetNy = (vy - 0.5) * 2;
      targetActive = 1;
      ensureLoop();
    };

    const resetPointer = () => {
      targetNx = 0;
      targetNy = 0;
      targetActive = 0;
      ensureLoop();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', resetPointer);
    window.addEventListener('blur', resetPointer);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', resetPointer);
      window.removeEventListener('blur', resetPointer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [highContrast, reducedMotion, reducedTransparency]);

  if (highContrast || reducedTransparency) return null;

  return (
    <>
      {/* Hidden SVG Optical Engine: fluid caustic refraction & gooey meniscus filters */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed w-0 h-0 overflow-hidden opacity-0"
        width="0"
        height="0"
      >
        <defs>
          <filter
            id="liquid-glass-refract"
            x="-15%"
            y="-15%"
            width="130%"
            height="130%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.011 0.015"
              numOctaves="2"
              seed="11"
              result="waveNoise"
            />
            <feGaussianBlur in="waveNoise" stdDeviation="3.5" result="smoothWave" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="smoothWave"
              scale="28"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>

          <filter id="liquid-gooey">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Fixed Daylight Optical Fluid Field behind all glass panels */}
      <div
        ref={stageRef}
        aria-hidden="true"
        className="liquid-ambient-stage fixed inset-0 z-0 pointer-events-none overflow-hidden"
      >
        {/* Deep diffused atmospheric caustic field */}
        <div
          className={`liquid-caustic-layer ${reducedMotion ? 'is-static' : ''}`}
          style={{ filter: 'url(#liquid-glass-refract)' }}
        >
          <div className="liquid-caustic-blob liquid-caustic-blob-sky" />
          <div className="liquid-caustic-blob liquid-caustic-blob-coral" />
          <div className="liquid-caustic-blob liquid-caustic-blob-mint" />
          <div className="liquid-caustic-blob liquid-caustic-blob-azure" />
        </div>

        {/* Multi-depth floating semi-transparent liquid caustics with varied blur & opacity */}
        <div
          className={`liquid-caustic-float-layer ${reducedMotion ? 'is-static' : ''}`}
        >
          {FLOATING_CAUSTICS.map((caustic) => (
            <div
              key={caustic.id}
              className="liquid-caustic-node-wrap"
              style={
                {
                  ...caustic.positionStyle,
                  '--caustic-depth-x': `${caustic.parallaxX}px`,
                  '--caustic-depth-y': `${caustic.parallaxY}px`,
                } as React.CSSProperties
              }
            >
              <div
                className={`liquid-caustic-node liquid-caustic-node--${caustic.variant} liquid-caustic-motion--${caustic.motion} ${
                  caustic.specularRim ? 'has-specular-rim' : ''
                }`}
                style={
                  {
                    borderRadius: caustic.borderRadius,
                    '--caustic-blur': `${caustic.blurPx}px`,
                    '--caustic-opacity': caustic.opacity,
                  } as React.CSSProperties
                }
              />
            </div>
          ))}
        </div>

        {/* Subtle smoothed pointer-following daylight prism bloom */}
        {!reducedMotion && <div className="liquid-caustic-pointer-bloom" />}

        {/* Subtle crystalline glass veil to keep overall daylight contrast serene */}
        <div className="liquid-ambient-veil" />
      </div>
    </>
  );
};

/**
 * Lightweight rAF-throttled pointer tracker updating --lg-x / --lg-y specular
 * highlight coordinates on hovered Liquid Glass surfaces without React re-renders.
 */
export function useLiquidGlassPointer(disabled = false): void {
  useEffect(() => {
    if (disabled || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const mediaQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mediaQuery?.matches) return;

    let activeEl: HTMLElement | null = null;
    let rafId: number | null = null;
    let lastClientX = 0;
    let lastClientY = 0;

    const clearActive = () => {
      if (activeEl) {
        activeEl.style.setProperty('--lg-active', '0');
        activeEl = null;
      }
    };

    const updateSpecular = () => {
      rafId = null;
      const target = document.elementFromPoint(lastClientX, lastClientY);
      const glassEl = target?.closest?.('.liquid-glass-interactive') as HTMLElement | null;

      if (activeEl && activeEl !== glassEl) {
        activeEl.style.setProperty('--lg-active', '0');
      }

      if (!glassEl) {
        activeEl = null;
        return;
      }

      const rect = glassEl.getBoundingClientRect();
      const x = Math.round(lastClientX - rect.left);
      const y = Math.round(lastClientY - rect.top);
      glassEl.style.setProperty('--lg-x', `${x}px`);
      glassEl.style.setProperty('--lg-y', `${y}px`);
      glassEl.style.setProperty('--lg-active', '1');
      activeEl = glassEl;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateSpecular);
      }
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', clearActive);
    window.addEventListener('blur', clearActive);

    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', clearActive);
      window.removeEventListener('blur', clearActive);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      clearActive();
    };
  }, [disabled]);
}
