import { motion } from "motion/react";
import { Activity, ArrowRight } from "lucide-react";
import { BrutalButton } from "./ui/BrutalButton.tsx";

interface LoginScreenProps {
  onConnectStrava: () => void;
  onContinueAsGuest: () => void;
}

export function LoginScreen({ onConnectStrava, onContinueAsGuest }: LoginScreenProps) {
  return (
    <div className="min-h-screen bg-bg flex flex-col items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full bg-surface rounded-[2rem] border-4 border-foreground shadow-brutal-xl p-8 text-center"
      >
        <div className="w-20 h-20 bg-primary text-white border-4 border-foreground shadow-brutal rounded-2xl flex items-center justify-center mx-auto mb-6 transform -rotate-3">
          <Activity className="w-10 h-10" />
        </div>
        <h1 className="text-4xl font-display font-black tracking-tight text-foreground mb-2">
          PaceBuddy
        </h1>
        <p className="text-foreground/70 mb-8 font-medium">
          Your AI running coach. Connect your Strava account to get a personalized training plan
          based on your actual running history, or continue as a guest and manually select your
          fitness level.
        </p>

        <BrutalButton variant="primary" size="lg" fullWidth onClick={onConnectStrava} className="mb-4">
          Connect with Strava
          <ArrowRight className="w-6 h-6 stroke-[3]" />
        </BrutalButton>

        <BrutalButton variant="secondary" size="lg" fullWidth onClick={onContinueAsGuest}>
          Continue as Guest
        </BrutalButton>

        <p className="mt-6 text-xs font-bold text-foreground/55">
          Powered by{" "}
          <a
            href="https://www.strava.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-display font-black tracking-wider text-[#FC4C02] hover:underline"
          >
            STRAVA
          </a>
        </p>
      </motion.div>
    </div>
  );
}
