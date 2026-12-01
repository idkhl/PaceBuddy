import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Loader2, LogOut } from "lucide-react";
import type { ManualFitness } from "../shared/types.ts";
import { api, getErrorMessage } from "./api/client.ts";
import { GoalForm } from "./components/GoalForm.tsx";
import { Header } from "./components/Header.tsx";
import { LoginScreen } from "./components/LoginScreen.tsx";
import { OverviewCard } from "./components/OverviewCard.tsx";
import { PlanView } from "./components/PlanView.tsx";
import { RecentRuns } from "./components/RecentRuns.tsx";
import { TipsCarousel } from "./components/TipsCarousel.tsx";
import { BrutalButton } from "./components/ui/BrutalButton.tsx";
import { useAuth } from "./hooks/useAuth.ts";
import { useTheme } from "./hooks/useTheme.ts";
import { parsePlanSections } from "./lib/planParser.ts";

export default function App() {
  const { isDarkMode, toggleTheme } = useTheme();
  const {
    isAuthenticated,
    isGuest,
    activities,
    loading,
    connectStrava,
    logout,
    enterGuestMode,
    exitGuestMode,
  } = useAuth();

  // Goal & manual fitness state
  const [raceDate, setRaceDate] = useState("");
  const [raceLength, setRaceLength] = useState("5k");
  const [timeGoal, setTimeGoal] = useState("");
  const [sessionsPerWeek, setSessionsPerWeek] = useState(3);
  const [manualFitness, setManualFitness] = useState<ManualFitness>({
    frequency: "0 times a week (Starting from scratch)",
    distance: "",
    time: "",
  });

  // Plan & UI state
  const [plan, setPlan] = useState("");
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [suggestingTime, setSuggestingTime] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [isGoalExpanded, setIsGoalExpanded] = useState(true);
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(false);
  const [currentTipIndex, setCurrentTipIndex] = useState(0);

  const parsedPlan = useMemo(() => parsePlanSections(plan), [plan]);

  const handleExit = async () => {
    if (isAuthenticated) {
      await logout();
    } else {
      exitGuestMode();
    }
    setPlan("");
  };

  const handleSavePlan = async () => {
    if (!plan || !isAuthenticated) return;
    setSavingPlan(true);
    try {
      const title = `${raceLength} Plan - Goal: ${timeGoal}`;
      await api.savePlan(title, plan);
      alert("Plan saved successfully!");
    } catch (err: unknown) {
      alert(getErrorMessage(err, "Could not save plan"));
    } finally {
      setSavingPlan(false);
    }
  };

  const handleGeneratePlan = async () => {
    if (!raceDate || !timeGoal.trim()) {
      alert("Please fill in all goal fields first.");
      return;
    }

    setGeneratingPlan(true);
    try {
      const { plan: nextPlan } = await api.generatePlan({
        raceDate,
        raceLength,
        timeGoal,
        sessionsPerWeek,
        manualFitness,
      });
      setPlan(nextPlan);
      setIsGoalExpanded(false);
      setIsOverviewExpanded(true);
      setCurrentTipIndex(0);
    } catch (err: unknown) {
      console.error("Error generating plan:", err);
      alert(`Failed to generate plan: ${getErrorMessage(err, "Unknown error")}. Please try again.`);
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleSuggestTime = async () => {
    if (!raceDate || !raceLength || !sessionsPerWeek) {
      alert(
        "Please fill in the Race Date, Race Length, and Sessions Per Week to get a customized time suggestion.",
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
    } catch (err: unknown) {
      console.error("Failed to suggest time", err);
      alert("Failed to suggest a time. Please enter one manually or try again.");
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
            onToggleExpanded={() => setIsGoalExpanded((prev) => !prev)}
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

          {plan && parsedPlan.overview && (
            <OverviewCard
              overview={parsedPlan.overview}
              expanded={isOverviewExpanded}
              onToggleExpanded={() => setIsOverviewExpanded((prev) => !prev)}
            />
          )}

          {plan && (
            <TipsCarousel
              tips={parsedPlan.tipsArray}
              currentIndex={currentTipIndex}
              onIndexChange={setCurrentTipIndex}
            />
          )}

          <RecentRuns
            activities={activities}
            manualFitness={manualFitness}
            onManualFitnessChange={setManualFitness}
          />
        </div>

        <div className="lg:col-span-7">
          <PlanView
            planContent={plan ? parsedPlan.weekly || plan : ""}
            canSave={Boolean(isAuthenticated)}
            saving={savingPlan}
            onSave={handleSavePlan}
          />
        </div>
      </main>
    </div>
  );
}
