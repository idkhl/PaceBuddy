import { motion } from "motion/react";
import { Loader2, Save, Target } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BrutalButton } from "./ui/BrutalButton.tsx";

interface PlanViewProps {
  planContent: string;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
}

export function PlanView({ planContent, canSave, saving, onSave }: PlanViewProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      className="bg-primary-hover/40 rounded-3xl border-4 border-foreground shadow-brutal-xl p-6 lg:p-10 min-h-[700px] h-full"
    >
      {planContent ? (
        <div className="flex flex-col h-full">
          {canSave && (
            <div className="flex justify-end mb-4">
              <BrutalButton variant="primary" size="sm" onClick={onSave} disabled={saving}>
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 stroke-[3]" />
                )}
                Save Plan
              </BrutalButton>
            </div>
          )}
          <div className="prose prose-stone prose-p:text-foreground/80 prose-li:text-foreground/80 prose-headings:font-display prose-headings:font-black prose-headings:tracking-tight prose-a:text-primary max-w-none bg-white p-6 rounded-2xl border-2 border-foreground/20">
            <div className="markdown-body">
              <Markdown remarkPlugins={[remarkGfm]}>{planContent}</Markdown>
            </div>
          </div>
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
