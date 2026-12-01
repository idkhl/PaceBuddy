import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  Check,
  Info,
  Loader2,
  Pencil,
  PersonStanding,
  Trash2,
  X,
} from "lucide-react";
import type { StoredPlan } from "../shared/types.ts";
import { api, getErrorMessage } from "./api/client.ts";
import { Footer } from "./components/Footer.tsx";
import { Header } from "./components/Header.tsx";
import { StructuredPlanView } from "./components/StructuredPlanView.tsx";
import { BrutalButton } from "./components/ui/BrutalButton.tsx";
import { useAppState } from "./context/AppStateContext.ts";
import { useTheme } from "./hooks/useTheme.ts";
import { useToast } from "./hooks/useToast.ts";
import { parseStoredPlan } from "./lib/planParser.ts";

const LegacyMarkdownPlan = lazy(() => import("./components/LegacyMarkdownPlan.tsx"));

/** SQLite stores CURRENT_TIMESTAMP in UTC without a timezone suffix ("YYYY-MM-DD HH:MM:SS"). */
function formatPlanDate(createdAt: string): string {
  const iso = createdAt.includes("T") ? createdAt : `${createdAt.replace(" ", "T")}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? createdAt : date.toLocaleDateString();
}

export default function SavedPlans() {
  const { isDarkMode, toggleTheme } = useTheme();
  const { isAuthenticated, loading: authLoading } = useAppState();
  const toast = useToast();

  const [plans, setPlans] = useState<StoredPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedPlan, setSelectedPlan] = useState<StoredPlan | null>(null);

  // Inline rename & delete confirmation state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    let active = true;
    (async () => {
      try {
        const data = await api.getSavedPlans();
        if (active) {
          setPlans(data);
          setSelectedPlan((prev) => prev ?? data[0] ?? null);
        }
      } catch (err: unknown) {
        if (active) setError(getErrorMessage(err, "Failed to load plans."));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authLoading, isAuthenticated]);

  const resolvedSelected = useMemo(
    () => (selectedPlan ? parseStoredPlan(selectedPlan.plan_text) : null),
    [selectedPlan],
  );

  const startRename = (plan: StoredPlan) => {
    setEditingId(plan.id);
    setDraftTitle(plan.title);
    setConfirmDeleteId(null);
  };

  const commitRename = async (id: number) => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      toast.error("Plan title cannot be empty.");
      return;
    }
    setBusyId(id);
    try {
      await api.renamePlan(id, trimmed);
      setPlans((prev) => prev.map((p) => (p.id === id ? { ...p, title: trimmed } : p)));
      setSelectedPlan((prev) => (prev?.id === id ? { ...prev, title: trimmed } : prev));
      setEditingId(null);
      toast.success("Plan renamed.");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Could not rename plan."));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setBusyId(id);
    try {
      await api.deletePlan(id);
      setPlans((prev) => {
        const remaining = prev.filter((p) => p.id !== id);
        setSelectedPlan((curr) => (curr?.id === id ? remaining[0] ?? null : curr));
        return remaining;
      });
      setConfirmDeleteId(null);
      toast.info("Plan deleted.");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Could not delete plan."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-bg selection:bg-primary selection:text-white pb-20">
      <Header
        isDarkMode={isDarkMode}
        onToggleTheme={toggleTheme}
        logoAsLink
        actions={
          <Link
            to="/"
            className="text-foreground/70 hover:text-foreground hover:-translate-y-0.5 bg-surface border-2 border-transparent hover:border-foreground hover:shadow-brutal px-4 py-2 rounded-xl flex items-center gap-2 text-sm font-bold transition-all active:translate-y-0 active:shadow-none"
          >
            <ArrowLeft className="w-4 h-4 stroke-[3]" />
            Back to Dashboard
          </Link>
        }
      />

      <main className="max-w-6xl mx-auto px-4 py-12">
        <h1 className="font-display font-black text-4xl uppercase tracking-widest text-foreground mb-8">
          Saved Training Plans
        </h1>

        {authLoading || loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
          </div>
        ) : !isAuthenticated ? (
          <div className="bg-surface border-4 border-foreground shadow-brutal p-10 rounded-2xl text-center text-foreground font-medium">
            <p className="text-xl font-bold mb-2">Connect your Strava account to save plans.</p>
            <p className="opacity-70 mb-6">
              Saved plans are tied to your Strava account so you can access them anytime.
            </p>
            <Link
              to="/"
              className="inline-block bg-primary text-white font-bold px-6 py-3 rounded-xl border-2 border-foreground shadow-brutal-sm hover:translate-y-px hover:shadow-brutal-xs active:translate-y-1 active:shadow-none transition-all"
            >
              Go to Dashboard
            </Link>
          </div>
        ) : error ? (
          <div className="bg-surface border-4 border-foreground shadow-brutal p-8 rounded-2xl text-center text-foreground font-bold">
            {error}
          </div>
        ) : plans.length === 0 ? (
          <div className="bg-surface border-4 border-foreground shadow-brutal p-12 rounded-2xl text-center text-foreground font-medium">
            <div className="w-20 h-20 bg-secondary/30 rounded-full flex items-center justify-center mx-auto mb-4 border-2 border-foreground">
              <Calendar className="w-10 h-10 text-foreground" />
            </div>
            <p className="text-xl font-bold mb-2">No saved plans yet.</p>
            <p className="opacity-70 mb-6">
              Generate your first training plan on the dashboard and save it!
            </p>
            <Link
              to="/"
              className="inline-block bg-primary text-white font-bold px-6 py-3 rounded-xl border-2 border-foreground shadow-brutal-sm hover:translate-y-px hover:shadow-brutal-xs active:translate-y-1 active:shadow-none transition-all"
            >
              Create a Plan
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-4 space-y-4">
              {plans.map((plan) => {
                const isSelected = selectedPlan?.id === plan.id;
                const isEditing = editingId === plan.id;
                const isConfirmingDelete = confirmDeleteId === plan.id;
                const isBusy = busyId === plan.id;

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border-4 transition-all ${
                      isSelected
                        ? "bg-primary text-white border-foreground shadow-brutal translate-y-[-2px]"
                        : "bg-surface text-foreground border-foreground shadow-brutal-sm hover:translate-y-[-2px] hover:shadow-brutal"
                    }`}
                  >
                    {isEditing ? (
                      <div className="p-4 space-y-3">
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(plan.id);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          maxLength={200}
                          aria-label="Plan title"
                          className="w-full p-2 rounded-lg border-2 border-foreground bg-surface text-foreground text-sm font-bold"
                          autoFocus
                        />
                        <div className="flex gap-2 justify-end">
                          <BrutalButton
                            variant="surface"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => setEditingId(null)}
                          >
                            <X className="w-3.5 h-3.5" />
                            Cancel
                          </BrutalButton>
                          <BrutalButton
                            variant="secondary"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => commitRename(plan.id)}
                          >
                            <Check className="w-3.5 h-3.5" />
                            Save
                          </BrutalButton>
                        </div>
                      </div>
                    ) : (
                      <div className="p-5 flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedPlan(plan)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <h3 className="font-display font-black text-lg mb-1 truncate">
                            {plan.title}
                          </h3>
                          <p
                            className={`text-xs font-bold ${
                              isSelected ? "text-white/80" : "text-foreground/60"
                            }`}
                          >
                            Generated on {formatPlanDate(plan.created_at)}
                          </p>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startRename(plan)}
                            aria-label={`Rename ${plan.title}`}
                            title="Rename plan"
                            className={`p-1.5 rounded-lg border-2 border-transparent transition-colors cursor-pointer ${
                              isSelected
                                ? "hover:bg-white/20 text-white"
                                : "hover:bg-foreground/10 text-foreground/70"
                            }`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(isConfirmingDelete ? null : plan.id);
                              setEditingId(null);
                            }}
                            aria-label={`Delete ${plan.title}`}
                            title="Delete plan"
                            className={`p-1.5 rounded-lg border-2 border-transparent transition-colors cursor-pointer ${
                              isSelected
                                ? "hover:bg-white/20 text-white"
                                : "hover:bg-rose-500/15 text-foreground/70 hover:text-rose-600"
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isConfirmingDelete && (
                      <div className="px-5 pb-4 pt-2 border-t-2 border-foreground/20 flex items-center justify-between gap-2 text-xs font-bold">
                        <span>Delete this plan?</span>
                        <div className="flex gap-2">
                          <BrutalButton
                            variant="surface"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </BrutalButton>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(plan.id)}
                            className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-foreground shadow-brutal-sm cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? "Deleting..." : "Delete"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-8">
              {selectedPlan && resolvedSelected ? (
                <div className="bg-surface rounded-3xl border-4 border-foreground shadow-brutal-xl p-6 lg:p-10 space-y-6">
                  <h2 className="font-display font-black text-2xl pb-4 border-b-4 border-foreground/10">
                    {selectedPlan.title}
                  </h2>

                  {resolvedSelected.kind === "structured" ? (
                    <div className="space-y-6">
                      {resolvedSelected.data.overview && (
                        <div className="bg-secondary/60 rounded-2xl border-2 border-foreground p-5">
                          <div className="flex items-center gap-2 font-display font-black text-base uppercase tracking-wider mb-2">
                            <Info className="w-5 h-5 stroke-[2.5]" />
                            Overview
                          </div>
                          <p className="text-sm font-medium text-foreground/90 leading-relaxed">
                            {resolvedSelected.data.overview}
                          </p>
                        </div>
                      )}

                      <StructuredPlanView weeks={resolvedSelected.data.weeks} />

                      {resolvedSelected.data.tips.length > 0 && (
                        <div className="bg-bg rounded-2xl border-2 border-foreground p-5">
                          <div className="flex items-center gap-2 font-display font-black text-base uppercase tracking-wider mb-3">
                            <PersonStanding className="w-5 h-5 stroke-[2.5]" />
                            Buddy&apos;s Tips
                          </div>
                          <ul className="space-y-2 text-sm font-medium text-foreground/85 list-disc pl-5">
                            {resolvedSelected.data.tips.map((tip, i) => (
                              <li key={i}>{tip}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <Suspense
                      fallback={
                        <div className="flex justify-center py-8">
                          <Loader2 className="w-6 h-6 animate-spin text-primary" />
                        </div>
                      }
                    >
                      <LegacyMarkdownPlan content={resolvedSelected.raw} />
                    </Suspense>
                  )}
                </div>
              ) : (
                <div className="bg-foreground/5 rounded-3xl border-4 border-dashed border-foreground/30 p-10 h-[500px] flex items-center justify-center text-foreground/50 font-bold text-center">
                  Select a plan from the list to view its details.
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
