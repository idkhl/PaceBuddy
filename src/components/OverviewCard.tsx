import { motion, AnimatePresence } from "motion/react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import Markdown from "react-markdown";

interface OverviewCardProps {
  overview: string;
  expanded: boolean;
  onToggleExpanded: () => void;
}

export function OverviewCard({ overview, expanded, onToggleExpanded }: OverviewCardProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-secondary rounded-3xl border-4 border-foreground shadow-brutal-xl overflow-hidden"
    >
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        aria-controls="overview-panel"
        className="w-full p-6 lg:p-8 flex items-center justify-between text-left focus-visible:outline-2 focus-visible:outline-primary focus:bg-foreground/5 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 text-foreground font-display font-black text-xl tracking-tight">
          <Info className="w-6 h-6 stroke-[3]" />
          Overview
        </div>
        <div className="text-foreground">
          {expanded ? (
            <ChevronUp className="w-6 h-6 stroke-[3]" />
          ) : (
            <ChevronDown className="w-6 h-6 stroke-[3]" />
          )}
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            id="overview-panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="px-6 pb-6 lg:px-8 lg:pb-8 border-t-2 border-foreground/10 pt-4"
          >
            <div className="prose prose-sm prose-stone prose-p:font-medium prose-p:text-foreground/90 max-w-none">
              <Markdown>{overview}</Markdown>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
