import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Loader2, LogOut } from "lucide-react";
import { api, getErrorMessage, type PlanStreamProgress } from "./api/client.ts";
import { Footer } from "./components/Footer.tsx";
import { GoalForm } from "./components/GoalForm.tsx";
import { Header } from "./components/Header.tsx";
import { LoginScreen } from "./components/LoginScreen.tsx";
import { OverviewCard } from "./components/OverviewCard.tsx";
import { PlanView } from "./components/PlanView.tsx";
import { RecentRuns } from "./components/RecentRuns.tsx";
import { TipsCarousel } from "./components/TipsCarousel.tsx";
import { BrutalButton } from "./components/ui/BrutalButton.tsx";
import { useAppState } from "./context/AppStateContext.ts";
import { useTheme } from "./hooks/useTheme.ts";
import { useToast } from "./hooks/useToast.ts";

export default function App() {
  const { isDarkMode, toggleTheme } = useTheme();
  const toast = useToast();
  const {
    isAuthenticated,
    isGuest,
    activities,
    loading,
    refreshingActivities,
    connectStrava,
    logout,
    refreshActivities,
    enterGuestMode,
    exitGuestMode,
    raceDate,
    setRaceDate,
    raceLength,
    setRaceLength,
    timeGoal,
    setTimeGoal,
    sessionsPerWeek,
    setSessionsPerWeek,
    manualFitness,
    setManualFitness,
    plan,
    setPlan,
    planSaved,
    setPlanSaved,
    isGoalExpanded,
    setIsGoalExpanded,
    isOverviewExpanded,
    setIsOverviewExpanded,
    currentTipIndex,
    setCurrentTipIndex,
  } = useAppState();

  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [streamProgress, setStreamProgress] = useState<PlanStreamProgress | null>(null);
  const [suggestingTime, setSuggestingTime] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);

  const handleExit = async () => {
    if (isAuthenticated) {
      await logout();
    } else {
      exitGuestMode();
    }
  };

  const handleSavePlan = async () => {
    if (!plan || !isAuthenticated || planSaved) return;
    setSavingPlan(true);
    try {
      const title = `${raceLength} Plan - Goal: ${timeGoal}`;
      await api.savePlan(title, JSON.stringify(plan));
      setPlanSaved(true);
      toast.success("Plan saved to your library!");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Could not save plan."));
    } finally {
      setSavingPlan(false);
    }
  };

  const handleGeneratePlan = async () => {
    if (!raceDate || !timeGoal.trim()) {
      toast.error("Please fill in all goal fields first.");
      return;
    }

    setGeneratingPlan(true);
    setStreamProgress(null);
    try {
      const nextPlan = await api.generatePlan(
        {
          raceDate,
          raceLength,
          timeGoal,
          sessionsPerWeek,
          manualFitness,
        },
        (progress) => setStreamProgress(progress),
      );
      setPlan(nextPlan);
      setPlanSaved(false);
      setIsGoalExpanded(false);
      setIsOverviewExpanded(true);
      setCurrentTipIndex(0);
      toast.success(`Your ${nextPlan.weeks.length}-week plan is ready!`);
    } catch (err: unknown) {
      console.error("Error generating plan:", err);
      toast.error(`Failed to generate plan: ${getErrorMessage(err, "Unknown error")}`);
    } finally {
      setGeneratingPlan(false);
      setStreamProgress(null);
    }
  };

  const handleSuggestTime = async () => {
    if (!raceDate || !raceLength || !sessionsPerWeek) {
      toast.error(
        "Please fill in the Race Date, Race Length, and Sessions Per Week first.",
      );
      return;
    }

    setSuggestingTime(true);
    try {
      const { time } = await api.suggestTimeGoal({
        raceDate,
        raceLength,
        sessionsPerWeek,
        manualFitness,
      });
      setTimeGoal(time);
      toast.success(`Suggested goal time: ${time}`);
    } catch (err: unknown) {
      console.error("Failed to suggest time", err);
      toast.error(getErrorMessage(err, "Failed to suggest a time. Please enter one manually."));
    } finally {
      setSuggestingTime(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAuthenticated && !isGuest) {
    return <LoginScreen onConnectStrava={connectStrava} onContinueAsGuest={enterGuestMode} />;
  }

  return (
    <div className="min-h-screen bg-bg selection:bg-primary selection:text-white pb-20">
      <Header
        isDarkMode={isDarkMode}
        onToggleTheme={toggleTheme}
        actions={
          <>
            {isAuthenticated && (
              <Link
                to="/saved-plans"
                className="text-foreground hover:text-foreground/80 flex items-center gap-2 text-sm font-bold transition-colors"
                title="View your saved plans"
              >
                <CalendarDays className="w-5 h-5 stroke-[2.5]" />
                Saved Plans
              </Link>
            )}
            <BrutalButton variant="ghost" size="sm" onClick={handleExit}>
              <LogOut className="w-4 h-4 stroke-[3]" />
              {isAuthenticated ? "Disconnect" : "Exit Guest Mode"}
            </BrutalButton>
          </>
        }
      />

      <main className="max-w-6xl mx-auto px-4 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-8">
          <GoalForm
            expanded={isGoalExpanded}
            onToggleExpanded={() => setIsGoalExpanded(!isGoalExpanded)}
            raceDate={raceDate}
            onRaceDateChange={setRaceDate}
            raceLength={raceLength}
            onRaceLengthChange={setRaceLength}
            timeGoal={timeGoal}
            onTimeGoalChange={setTimeGoal}
            sessionsPerWeek={sessionsPerWeek}
            onSessionsPerWeekChange={setSessionsPerWeek}
            suggestingTime={suggestingTime}
            generatingPlan={generatingPlan}
            onSuggestTime={handleSuggestTime}
            onGeneratePlan={handleGeneratePlan}
          />

          {plan && plan.overview && (
            <OverviewCard
              overview={plan.overview}
              expanded={isOverviewExpanded}
              onToggleExpanded={() => setIsOverviewExpanded(!isOverviewExpanded)}
            />
          )}

          {plan && (
            <TipsCarousel
              tips={plan.tips}
              currentIndex={currentTipIndex}
              onIndexChange={setCurrentTipIndex}
            />
          )}

          <RecentRuns
            activities={activities}
            manualFitness={manualFitness}
            onManualFitnessChange={setManualFitness}
            canRefresh={Boolean(isAuthenticated)}
            refreshing={refreshingActivities}
            onRefresh={refreshActivities}
          />
        </div>

        <div className="lg:col-span-7">
          <PlanView
            plan={plan}
            generating={generatingPlan}
            progress={streamProgress}
            canSave={Boolean(isAuthenticated)}
            saving={savingPlan}
            saved={planSaved}
            onSave={handleSavePlan}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
