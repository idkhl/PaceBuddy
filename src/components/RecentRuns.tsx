import { motion } from "motion/react";
import { RefreshCw, TrendingUp } from "lucide-react";
import { MANUAL_FREQUENCIES, type ManualFitness, type RunSummary } from "../../shared/types.ts";
import { formatPace } from "../lib/running.ts";

interface RecentRunsProps {
  activities: RunSummary[];
  manualFitness: ManualFitness;
  onManualFitnessChange: (next: ManualFitness) => void;
  canRefresh?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

function formatRunDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : SHORT_DATE_FORMATTER.format(date);
}

export function RecentRuns({
  activities,
  manualFitness,
  onManualFitnessChange,
  canRefresh = false,
  refreshing = false,
  onRefresh,
}: RecentRunsProps) {
  return (
    <motion.section
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: 0.1 }}
      className="bg-primary text-white rounded-3xl border-4 border-foreground shadow-brutal-xl overflow-hidden"
    >
      <div className="p-6 lg:p-8">
        <div className="flex items-center justify-between mb-6 border-b-2 border-white/20 pb-4">
          <div className="flex items-center gap-3 font-display font-black">
            <div className="bg-surface text-foreground p-2 border-2 border-foreground rounded-lg transform -rotate-3">
              <TrendingUp className="w-6 h-6 stroke-[3]" />
            </div>
            <h2 className="text-2xl uppercase tracking-widest">Recent Runs</h2>
          </div>
          <div className="flex items-center gap-2">
            {canRefresh && onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                aria-label="Refresh Strava runs"
                title="Refresh runs from Strava"
                className="bg-surface text-foreground border-2 border-foreground shadow-brutal-sm hover:translate-y-px hover:shadow-brutal-xs p-1.5 rounded-lg transition-all cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 stroke-[3] ${refreshing ? "animate-spin" : ""}`} />
              </button>
            )}
            <span className="text-sm font-black bg-surface text-foreground border-2 border-foreground shadow-brutal-sm px-3 py-1 rounded-full">
              {activities.length}
            </span>
          </div>
        </div>

        <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2">
          {activities.length === 0 ? (
            <div className="p-5 bg-white/10 rounded-2xl border-2 border-white/20 space-y-5">
              <p className="text-sm font-medium">
                No recent runs found on Strava. Tell us about your current fitness:
              </p>
              <div>
                <label
                  htmlFor="manual-frequency"
                  className="block text-xs font-black mb-2 tracking-wide"
                >
                  FREQUENCY
                </label>
                <select
                  id="manual-frequency"
                  value={manualFitness.frequency}
                  onChange={(e) =>
                    onManualFitnessChange({ ...manualFitness, frequency: e.target.value })
                  }
                  className="w-full p-3 rounded-xl border-2 border-transparent bg-white/20 text-white font-medium focus:bg-surface focus:text-foreground transition-colors"
                >
                  {MANUAL_FREQUENCIES.map((freq) => (
                    <option key={freq} value={freq} className="bg-surface text-foreground">
                      {freq}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="manual-distance"
                    className="block text-xs font-black mb-2 tracking-wide"
                  >
                    MAX DIST (km)
                  </label>
                  <input
                    id="manual-distance"
                    type="number"
                    value={manualFitness.distance}
                    onChange={(e) =>
                      onManualFitnessChange({ ...manualFitness, distance: e.target.value })
                    }
                    placeholder="e.g., 5"
                    className="w-full p-3 rounded-xl border-2 border-transparent bg-white/20 text-white placeholder-white/50 font-black focus:bg-surface focus:text-foreground transition-colors"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-time"
                    className="block text-xs font-black mb-2 tracking-wide"
                  >
                    TIME (MM:SS)
                  </label>
                  <input
                    id="manual-time"
                    type="text"
                    value={manualFitness.time}
                    onChange={(e) =>
                      onManualFitnessChange({ ...manualFitness, time: e.target.value })
                    }
                    placeholder="30:00"
                    className="w-full p-3 rounded-xl border-2 border-transparent bg-white/20 text-white placeholder-white/50 font-black focus:bg-surface focus:text-foreground transition-colors"
                  />
                </div>
              </div>
            </div>
          ) : (
            activities.slice(0, 10).map((activity, i) => (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                key={activity.id}
                className="p-4 rounded-2xl bg-surface border-2 border-foreground shadow-brutal text-foreground hover:-translate-y-1 hover:shadow-brutal-lg transition-all"
              >
                <div className="flex justify-between items-start mb-2">
                  <div className="font-black font-display text-lg tracking-tight truncate pr-4">
                    {activity.name}
                  </div>
                  <div className="text-xs font-bold text-foreground/60 whitespace-nowrap bg-foreground/10 px-2 py-1 rounded-md border border-foreground/20">
                    {formatRunDate(activity.start_date)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-foreground/50 font-bold uppercase tracking-wider">
                      Dist
                    </span>
                    <span>
                      <strong className="text-foreground text-lg">
                        {(activity.distance / 1000).toFixed(2)}
                      </strong>{" "}
                      km
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] text-foreground/50 font-bold uppercase tracking-wider">
                      Time
                    </span>
                    <span>
                      <strong className="text-foreground text-lg">
                        {Math.round(activity.moving_time / 60)}
                      </strong>{" "}
                      min
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] text-foreground/50 font-bold uppercase tracking-wider">
                      Pace
                    </span>
                    <span>
                      <strong className="text-foreground text-lg">
                        {formatPace(activity.average_speed)}
                      </strong>{" "}
                      /km
                    </span>
                  </div>
                  {activity.average_heartrate != null && activity.average_heartrate > 0 && (
                    <div className="flex flex-col">
                      <span className="text-[10px] text-foreground/50 font-bold uppercase tracking-wider">
                        HR
                      </span>
                      <span>
                        <strong className="text-primary-hover text-lg">
                          {Math.round(activity.average_heartrate)}
                        </strong>{" "}
                        bpm
                      </span>
                    </div>
                  )}
                </div>
              </motion.div>
            ))
          )}
        </div>
        {activities.length > 10 && (
          <p className="mt-3 text-center text-xs font-bold text-white/75">
            Showing 10 most recent of {activities.length} runs
          </p>
        )}
      </div>
    </motion.section>
  );
}
