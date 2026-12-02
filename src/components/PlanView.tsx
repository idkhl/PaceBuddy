import { motion } from "motion/react";
import { Check, Loader2, Save, Sparkles, Target } from "lucide-react";
import type { StructuredPlan } from "../../shared/types.ts";
import type { PlanStreamProgress } from "../api/client.ts";
import { StructuredPlanView } from "./StructuredPlanView.tsx";
import { BrutalButton } from "./ui/BrutalButton.tsx";

interface PlanViewProps {
  plan: StructuredPlan | null;
  generating: boolean;
  progress: PlanStreamProgress | null;
  canSave: boolean;
  saving: boolean;
  saved: boolean;
  onSave: () => void;
}

export function PlanView({
  plan,
  generating,
  progress,
  canSave,
  saving,
  saved,
  onSave,
}: PlanViewProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      className="bg-primary-hover/40 rounded-3xl border-4 border-foreground shadow-brutal-xl p-6 lg:p-10 min-h-[700px] h-full"
    >
      {generating ? (
        <div className="h-full flex flex-col items-center justify-center text-center space-y-6 py-20">
          <div className="w-24 h-24 bg-surface border-4 border-foreground shadow-brutal rounded-[2rem] flex items-center justify-center">
            <Loader2 className="w-12 h-12 text-primary animate-spin" />
          </div>
          <div className="max-w-sm space-y-2">
            <h3 className="font-display font-black text-2xl text-foreground tracking-tight flex items-center justify-center gap-2">
              <Sparkles className="w-6 h-6 text-primary" />
              Crafting Your Plan...
            </h3>
            <p className="font-bold text-sm text-foreground/80">
              {progress && progress.weeksDetected > 0
                ? `Scheduling week ${progress.weeksDetected}...`
                : "Analyzing your pace, fitness, and goal..."}
            </p>
            {progress && progress.receivedChars > 0 && (
              <p className="font-mono text-xs font-bold text-foreground/55">
                Streaming live ({progress.weeksDetected} {progress.weeksDetected === 1 ? "week" : "weeks"} drafted)
              </p>
            )}
          </div>
        </div>
      ) : plan ? (
        <div className="flex flex-col h-full">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h2 className="font-display font-black text-2xl uppercase tracking-wider text-foreground">
              Training Schedule
              <span className="ml-2 text-sm font-mono font-bold text-foreground/70">
                ({plan.weeks.length} {plan.weeks.length === 1 ? "week" : "weeks"})
              </span>
            </h2>
            {canSave && (
              <BrutalButton
                variant={saved ? "secondary" : "primary"}
                size="sm"
                onClick={onSave}
                disabled={saving || saved}
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : saved ? (
                  <Check className="w-4 h-4 stroke-[3]" />
                ) : (
                  <Save className="w-4 h-4 stroke-[3]" />
                )}
                {saved ? "Saved" : "Save Plan"}
              </BrutalButton>
            )}
          </div>
          <StructuredPlanView weeks={plan.weeks} />
        </div>
      ) : (
        <div className="h-full flex flex-col items-center justify-center text-center text-foreground/60 space-y-6 py-20">
          <div className="w-24 h-24 bg-foreground/10 border-4 border-foreground/20 rounded-[2rem] flex items-center justify-center transform rotate-6">
            <Target className="w-12 h-12 text-foreground/50" />
          </div>
          <div className="max-w-xs">
            <h3 className="font-display font-black text-2xl text-foreground mb-2 tracking-tight">
              Ready to Run?
            </h3>
            <p className="font-medium">
              Set a goal and generate your personalized training plan crafted by AI.
            </p>
          </div>
        </div>
      )}
    </motion.section>
  );
}
