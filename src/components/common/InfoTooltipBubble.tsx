import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Info, X } from 'lucide-react';

interface InfoTooltipBubbleProps {
  titleHi: string;
  titleEn: string;
  descHi: string;
  descEn: string;
  lang: 'hi' | 'en';
  variant?: 'light' | 'dark' | 'amber' | 'teal';
  align?: 'left' | 'right' | 'center';
}

const TOP_CLASSES: { px: number; cls: string }[] = [
  { px: 48, cls: 'top-[48px]' },
  { px: 64, cls: 'top-[64px]' },
  { px: 80, cls: 'top-[80px]' },
  { px: 96, cls: 'top-[96px]' },
  { px: 112, cls: 'top-[112px]' },
  { px: 128, cls: 'top-[128px]' },
  { px: 144, cls: 'top-[144px]' },
  { px: 160, cls: 'top-[160px]' },
  { px: 176, cls: 'top-[176px]' },
  { px: 192, cls: 'top-[192px]' },
  { px: 208, cls: 'top-[208px]' },
  { px: 224, cls: 'top-[224px]' },
  { px: 240, cls: 'top-[240px]' },
  { px: 256, cls: 'top-[256px]' },
  { px: 272, cls: 'top-[272px]' },
  { px: 288, cls: 'top-[288px]' },
  { px: 304, cls: 'top-[304px]' },
  { px: 320, cls: 'top-[320px]' },
  { px: 336, cls: 'top-[336px]' },
  { px: 352, cls: 'top-[352px]' },
  { px: 368, cls: 'top-[368px]' },
  { px: 384, cls: 'top-[384px]' },
  { px: 400, cls: 'top-[400px]' },
  { px: 416, cls: 'top-[416px]' },
  { px: 432, cls: 'top-[432px]' },
  { px: 448, cls: 'top-[448px]' },
  { px: 464, cls: 'top-[464px]' },
  { px: 480, cls: 'top-[480px]' },
  { px: 500, cls: 'top-[500px]' },
  { px: 520, cls: 'top-[520px]' },
  { px: 540, cls: 'top-[540px]' },
  { px: 560, cls: 'top-[560px]' },
];

const BOTTOM_CLASSES: { px: number; cls: string }[] = [
  { px: 72, cls: 'bottom-[72px]' },
  { px: 88, cls: 'bottom-[88px]' },
  { px: 104, cls: 'bottom-[104px]' },
  { px: 120, cls: 'bottom-[120px]' },
  { px: 136, cls: 'bottom-[136px]' },
  { px: 152, cls: 'bottom-[152px]' },
  { px: 168, cls: 'bottom-[168px]' },
  { px: 184, cls: 'bottom-[184px]' },
  { px: 200, cls: 'bottom-[200px]' },
  { px: 216, cls: 'bottom-[216px]' },
  { px: 232, cls: 'bottom-[232px]' },
  { px: 248, cls: 'bottom-[248px]' },
];

function getClosestClass(targetPx: number, list: { px: number; cls: string }[]): string {
  let best = list[0];
  let bestDiff = Math.abs(targetPx - best.px);
  for (let i = 1; i < list.length; i++) {
    const diff = Math.abs(targetPx - list[i].px);
    if (diff < bestDiff) {
      best = list[i];
      bestDiff = diff;
    }
  }
  return best.cls;
}

export const InfoTooltipBubble: React.FC<InfoTooltipBubbleProps> = ({
  titleHi,
  titleEn,
  descHi,
  descEn,
  lang,
  variant = 'light',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [verticalClass, setVerticalClass] = useState('top-[128px]');
  const [horizontalClass, setHorizontalClass] = useState('left-1/2 -translate-x-1/2');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);

  const computePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const centerX = rect.left + rect.width / 2;

    // Horizontal clamping so the bubble NEVER goes off the left or right screen edge
    if (vw < 480) {
      if (centerX < vw * 0.36) {
        setHorizontalClass('left-3');
      } else if (centerX > vw * 0.64) {
        setHorizontalClass('right-3');
      } else {
        setHorizontalClass('left-1/2 -translate-x-1/2');
      }
    } else {
      // On wider screens, keep within the centered max-w-md app column
      if (centerX < vw * 0.45) {
        setHorizontalClass('left-1/2 -translate-x-[95%]');
      } else if (centerX > vw * 0.55) {
        setHorizontalClass('left-1/2 -translate-x-[5%]');
      } else {
        setHorizontalClass('left-1/2 -translate-x-1/2');
      }
    }

    // Vertical clamping: open below button unless too close to bottom of viewport
    if (rect.bottom + 150 > vh) {
      const distFromBottom = Math.max(72, vh - rect.top + 8);
      setVerticalClass(getClosestClass(distFromBottom, BOTTOM_CLASSES));
    } else {
      const distFromTop = Math.max(48, rect.bottom + 8);
      setVerticalClass(getClosestClass(distFromTop, TOP_CLASSES));
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    computePosition();

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        bubbleRef.current &&
        !bubbleRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      computePosition();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen, computePosition]);

  const iconStyles =
    variant === 'dark'
      ? 'bg-white/20 hover:bg-white/30 text-white border-white/30'
      : variant === 'amber'
      ? 'bg-slate-950/15 hover:bg-slate-950/25 text-slate-950 border-slate-950/25'
      : variant === 'teal'
      ? 'bg-teal-400/25 hover:bg-teal-400/40 text-teal-100 border-teal-300/40'
      : 'bg-indigo-100 dark:bg-indigo-950/80 hover:bg-indigo-200 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700';

  return (
    <span
      className="relative inline-flex items-center align-middle"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!isOpen) {
            computePosition();
          }
          setIsOpen((prev) => !prev);
        }}
        title={lang === 'hi' ? 'इसका मतलब जानें (Info)' : 'What does this mean?'}
        aria-label="Info Explanation"
        className={`w-4 h-4 rounded-full border inline-flex items-center justify-center transition active:scale-90 cursor-pointer shrink-0 ${iconStyles}`}
      >
        <Info className="w-2.5 h-2.5 stroke-[2.6]" />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={bubbleRef}
            onClick={(e) => e.stopPropagation()}
            className={`fixed ${verticalClass} ${horizontalClass} z-[100] w-[calc(100vw-24px)] max-w-[280px] p-3 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white border border-indigo-500/40 shadow-2xl text-left normal-case tracking-normal animate-in fade-in zoom-in-95 duration-150`}
          >
            <div className="flex items-start justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-4 h-4 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-300 inline-flex items-center justify-center shrink-0">
                  <Info className="w-2.5 h-2.5" />
                </span>
                <span className="text-[11px] font-black text-indigo-200 leading-tight">
                  {lang === 'hi' ? titleHi : titleEn}
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                }}
                className="text-slate-400 hover:text-white p-0.5 rounded-full shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] font-medium text-slate-200 leading-relaxed">
              {lang === 'hi' ? descHi : descEn}
            </p>
          </div>,
          document.body
        )}
    </span>
  );
};
