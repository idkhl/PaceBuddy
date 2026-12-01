import type { PlanWeek } from "../../shared/types.ts";

interface StructuredPlanViewProps {
  weeks: PlanWeek[];
}

function getSessionBadgeClass(type: string): string {
  const lower = type.toLowerCase();
  if (lower.includes("interval")) return "bg-amber-300 text-slate-900 border-foreground";
  if (lower.includes("tempo")) return "bg-violet-300 text-slate-900 border-foreground";
  if (lower.includes("long")) return "bg-primary text-white border-foreground";
  return "bg-secondary text-foreground border-foreground";
}

export function StructuredPlanView({ weeks }: StructuredPlanViewProps) {
  return (
    <div className="space-y-5">
      {weeks.map((week) => (
        <div
          key={`${week.weekNumber}-${week.label}`}
          className="bg-surface rounded-2xl border-2 border-foreground shadow-brutal-sm overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-bg border-b-2 border-foreground/20 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-black text-lg text-foreground tracking-tight">
              {week.label || `Week ${week.weekNumber}`}
            </h3>
            {week.focus && (
              <span className="text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-secondary/70 text-foreground border border-foreground/30">
                {week.focus}
              </span>
            )}
          </div>

          <ul className="divide-y divide-foreground/10">
            {week.sessions.map((session, idx) => (
              <li
                key={`${week.weekNumber}-${idx}-${session.day}`}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-4"
              >
                <div className="flex items-center gap-2 shrink-0 sm:w-44">
                  <span
                    className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md border-2 ${getSessionBadgeClass(session.type)}`}
                  >
                    {session.type}
                  </span>
                  <span className="text-xs font-bold text-foreground/60 truncate">
                    {session.day}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm text-foreground leading-snug">
                    {session.summary}
                  </p>
                  {session.notes && (
                    <p className="text-xs font-medium text-foreground/65 mt-1">{session.notes}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
