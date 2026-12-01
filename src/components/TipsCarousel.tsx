import { motion, AnimatePresence } from "motion/react";
import { ChevronLeft, ChevronRight, PersonStanding } from "lucide-react";

interface TipsCarouselProps {
  tips: string[];
  currentIndex: number;
  onIndexChange: (nextIndex: number) => void;
}

export function TipsCarousel({ tips, currentIndex, onIndexChange }: TipsCarouselProps) {
  if (tips.length === 0) return null;
  const safeIndex = currentIndex % tips.length;

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface rounded-3xl border-4 border-foreground shadow-brutal-xl p-6 lg:p-8"
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3 text-foreground font-display font-black text-xl tracking-tight">
          <PersonStanding className="w-6 h-6 stroke-[3]" />
          Buddy&apos;s Tips
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous tip"
            onClick={() => onIndexChange((safeIndex - 1 + tips.length) % tips.length)}
            className="p-1 rounded-lg border-2 border-foreground hover:bg-foreground/10 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[3]" />
          </button>
          <span className="text-xs font-black font-mono">
            {safeIndex + 1}/{tips.length}
          </span>
          <button
            type="button"
            aria-label="Next tip"
            onClick={() => onIndexChange((safeIndex + 1) % tips.length)}
            className="p-1 rounded-lg border-2 border-foreground hover:bg-foreground/10 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 stroke-[3]" />
          </button>
        </div>
      </div>
      <div className="relative min-h-20 flex items-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={safeIndex}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="w-full text-foreground/90 font-bold text-sm leading-relaxed"
          >
            {tips[safeIndex]}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
