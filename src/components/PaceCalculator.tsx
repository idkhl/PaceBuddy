import { useState } from "react";
import { motion } from "motion/react";
import { Calculator } from "lucide-react";
import { RACE_DISTANCES } from "../../shared/types.ts";
import {
  distanceKmToRaceLength,
  formatTime,
  formatTimeGoal,
  predictRiegelTime,
} from "../lib/running.ts";
import { useToast } from "../hooks/useToast.ts";
import { BrutalButton } from "./ui/BrutalButton.tsx";

interface PaceCalculatorProps {
  onApply: (raceLength: string, timeGoal: string) => void;
}

export function PaceCalculator({ onApply }: PaceCalculatorProps) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [recentDist, setRecentDist] = useState<number>(5);
  const [recentHours, setRecentHours] = useState<string>("0");
  const [recentMinutes, setRecentMinutes] = useState<string>("25");
  const [recentSeconds, setRecentSeconds] = useState<string>("0");
  const [targetDist, setTargetDist] = useState<number>(10);

  const h = Number(recentHours || 0);
  const m = Number(recentMinutes || 0);
  const s = Number(recentSeconds || 0);
  const hasInvalidComponent =
    !Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s) || h < 0 || m < 0 || s < 0;
  const recentTimeSecs = hasInvalidComponent ? 0 : h * 3600 + m * 60 + s;

  const { estimatedTimeSecs, estimatedPaceSecs } = predictRiegelTime(
    recentTimeSecs,
    recentDist,
    targetDist,
  );

  const handleApply = () => {
    if (!estimatedTimeSecs) {
      toast.error("Please enter a valid recent time first.");
      return;
    }
    onApply(distanceKmToRaceLength(targetDist), formatTimeGoal(estimatedTimeSecs));
    setOpen(false);
  };

  return (
    <div className="mt-6 pt-6 border-t-2 border-foreground/20 mb-8">
      <BrutalButton
        variant="dashed"
        size="md"
        fullWidth
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="py-3 font-bold"
      >
        <Calculator className="w-5 h-5" />
        {open ? "Hide Race Pace Calculator" : "Use Pace Calculator"}
      </BrutalButton>

      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          className="mt-4 p-5 bg-secondary/30 rounded-2xl border-2 border-foreground shadow-brutal space-y-4 overflow-hidden"
        >
          <h3 className="font-display font-black text-foreground text-lg uppercase tracking-wider">
            Predict Pace
          </h3>
          <p className="text-xs font-medium text-foreground/70">
            Based on Riegel&apos;s formula. Compare a recent best effort to your new goal.
          </p>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="calc-recent-dist"
                className="block text-xs font-bold text-foreground/90 mb-1"
              >
                Recent Dist.
              </label>
              <select
                id="calc-recent-dist"
                value={recentDist}
                onChange={(e) => setRecentDist(Number(e.target.value))}
                className="w-full p-2.5 rounded-lg border-2 border-foreground bg-surface text-foreground font-medium text-sm focus:ring-0"
              >
                {RACE_DISTANCES.map((d) => (
                  <option key={d.km} value={d.km}>
                    {d.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="calc-target-dist"
                className="block text-xs font-bold text-foreground/90 mb-1"
              >
                Target Dist.
              </label>
              <select
                id="calc-target-dist"
                value={targetDist}
                onChange={(e) => setTargetDist(Number(e.target.value))}
                className="w-full p-2.5 rounded-lg border-2 border-foreground bg-surface text-foreground font-medium text-sm focus:ring-0"
              >
                {RACE_DISTANCES.map((d) => (
                  <option key={d.km} value={d.km}>
                    {d.shortLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-foreground/90 mb-1">
              Recent Time (HH:MM:SS)
            </span>
            <div className="flex gap-2">
              <input
                type="number"
                min="0"
                aria-label="Recent hours"
                value={recentHours}
                onChange={(e) => setRecentHours(e.target.value)}
                className="w-1/3 p-2.5 rounded-lg border-2 border-foreground bg-surface text-foreground text-center font-medium focus:ring-0"
                placeholder="HH"
              />
              <input
                type="number"
                min="0"
                max="59"
                aria-label="Recent minutes"
                value={recentMinutes}
                onChange={(e) => setRecentMinutes(e.target.value)}
                className="w-1/3 p-2.5 rounded-lg border-2 border-foreground bg-surface text-foreground text-center font-medium focus:ring-0"
                placeholder="MM"
              />
              <input
                type="number"
                min="0"
                max="59"
                aria-label="Recent seconds"
                value={recentSeconds}
                onChange={(e) => setRecentSeconds(e.target.value)}
                className="w-1/3 p-2.5 rounded-lg border-2 border-foreground bg-surface text-foreground text-center font-medium focus:ring-0"
                placeholder="SS"
              />
            </div>
          </div>

          <div className="bg-bg border-2 border-foreground rounded-xl p-4 flex justify-between items-center text-foreground mt-2">
            <div>
              <div className="text-[10px] text-foreground/70 font-bold uppercase tracking-widest mb-1">
                Estimated Time
              </div>
              <div className="text-xl font-black font-display text-primary">
                {formatTime(estimatedTimeSecs)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-foreground/70 font-bold uppercase tracking-widest mb-1">
                Target Pace
              </div>
              <div className="text-xl font-black font-display text-foreground">
                {formatTime(estimatedPaceSecs)} <span className="text-sm">/km</span>
              </div>
            </div>
          </div>

          <BrutalButton variant="surface" size="md" fullWidth onClick={handleApply} className="mt-2">
            Apply to Goal
          </BrutalButton>
        </motion.div>
      )}
    </div>
  );
}
