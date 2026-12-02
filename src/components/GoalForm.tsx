import { motion, AnimatePresence } from "motion/react";
import { ArrowRight, ChevronDown, ChevronUp, Loader2, Target, Wand2 } from "lucide-react";
import { RACE_DISTANCES } from "../../shared/types.ts";
import { formatTimeGoalInput } from "../lib/running.ts";
import { PaceCalculator } from "./PaceCalculator.tsx";
import { BrutalButton } from "./ui/BrutalButton.tsx";

interface GoalFormProps {
  expanded: boolean;
  onToggleExpanded: () => void;
  raceDate: string;
  onRaceDateChange: (value: string) => void;
  raceLength: string;
  onRaceLengthChange: (value: string) => void;
  timeGoal: string;
  onTimeGoalChange: (value: string) => void;
  sessionsPerWeek: number;
  onSessionsPerWeekChange: (value: number) => void;
  suggestingTime: boolean;
  generatingPlan: boolean;
  onSuggestTime: () => void;
  onGeneratePlan: () => void;
}

const INPUT_CLASS =
  "w-full p-3.5 rounded-xl border-2 border-foreground focus:outline-none focus:ring-0 focus:shadow-primary focus:-translate-y-1 bg-surface transition-all text-sm font-bold text-foreground";

const SESSIONS_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const;

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function GoalForm({
  expanded,
  onToggleExpanded,
  raceDate,
  onRaceDateChange,
  raceLength,
  onRaceLengthChange,
  timeGoal,
  onTimeGoalChange,
  sessionsPerWeek,
  onSessionsPerWeekChange,
  suggestingTime,
  generatingPlan,
  onSuggestTime,
  onGeneratePlan,
}: GoalFormProps) {
  return (
    <motion.section
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      className="bg-surface rounded-3xl border-4 border-foreground shadow-brutal-xl overflow-hidden"
    >
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        aria-controls="goal-form-panel"
        className="w-full p-6 lg:p-8 flex items-center justify-between text-left focus-visible:outline-2 focus-visible:outline-primary focus:bg-foreground/5 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 text-foreground">
          <div className="bg-secondary p-2 border-2 border-foreground rounded-lg transform rotate-3">
            <Target className="w-6 h-6 stroke-[3]" />
          </div>
          <h2 className="font-display font-black text-2xl uppercase tracking-widest">Your Goal</h2>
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
            id="goal-form-panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="px-6 pb-6 lg:px-8 lg:pb-8 border-t-2 border-foreground/10 mb-0"
          >
            <div className="space-y-5 mb-8 pt-4">
              <div>
                <label
                  htmlFor="goal-race-date"
                  className="block text-xs font-black text-foreground mb-2 uppercase tracking-wide"
                >
                  Race Date
                </label>
                <input
                  id="goal-race-date"
                  type="date"
                  min={getLocalTodayIso()}
                  value={raceDate}
                  onChange={(e) => onRaceDateChange(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="goal-race-length"
                  className="block text-xs font-black text-foreground mb-2 uppercase tracking-wide"
                >
                  Race Length
                </label>
                <select
                  id="goal-race-length"
                  value={raceLength}
                  onChange={(e) => onRaceLengthChange(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {RACE_DISTANCES.map((d) => (
                    <option key={d.label} value={d.label}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between items-end mb-2">
                  <label
                    htmlFor="goal-time"
                    className="block text-xs font-black text-foreground uppercase tracking-wide"
                  >
                    Time Goal
                  </label>
                  <BrutalButton
                    variant="primary"
                    size="xs"
                    onClick={onSuggestTime}
                    disabled={suggestingTime || !raceDate || !raceLength || !sessionsPerWeek}
                    title="Suggest a realistic time based on your data and race date"
                  >
                    {suggestingTime ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5" />
                    )}
                    Suggest
                  </BrutalButton>
                </div>
                <input
                  id="goal-time"
                  type="text"
                  value={timeGoal}
                  onChange={(e) => onTimeGoalChange(formatTimeGoalInput(e.target.value))}
                  placeholder="HH:MM:SS (e.g. 00:45:00)"
                  maxLength={8}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor="goal-sessions"
                  className="block text-xs font-black text-foreground mb-2 uppercase tracking-wide"
                >
                  Sessions Per Week
                </label>
                <select
                  id="goal-sessions"
                  value={sessionsPerWeek}
                  onChange={(e) => onSessionsPerWeekChange(Number(e.target.value))}
                  className={INPUT_CLASS}
                >
                  {SESSIONS_OPTIONS.map((count) => (
                    <option key={count} value={count}>
                      {count} {count === 1 ? "session / week" : "sessions / week"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <PaceCalculator
              onApply={(nextLength, nextTime) => {
                onRaceLengthChange(nextLength);
                onTimeGoalChange(nextTime);
              }}
            />

            <BrutalButton
              variant="primary"
              size="lg"
              fullWidth
              onClick={onGeneratePlan}
              disabled={generatingPlan || !raceDate || !timeGoal.trim()}
              className="text-xl tracking-wide gap-3"
            >
              {generatingPlan ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin" />
                  Generating Plan...
                </>
              ) : (
                <>
                  Generate Plan
                  <ArrowRight className="w-6 h-6 stroke-[3]" />
                </>
              )}
            </BrutalButton>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
