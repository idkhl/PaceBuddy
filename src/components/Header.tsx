import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Activity, Moon, Sun } from "lucide-react";
import { BrutalButton } from "./ui/BrutalButton.tsx";

interface HeaderProps {
  isDarkMode: boolean;
  onToggleTheme: () => void;
  logoAsLink?: boolean;
  actions?: ReactNode;
}

export function Header({ isDarkMode, onToggleTheme, logoAsLink = false, actions }: HeaderProps) {
  const brand = (
    <>
      <div className="bg-primary text-white p-2 rounded-xl border-2 border-foreground transform -rotate-6">
        <Activity className="w-6 h-6 stroke-[3]" />
      </div>
      PaceBuddy
    </>
  );

  return (
    <header className="bg-surface border-b-4 border-foreground sticky top-0 z-20 shadow-[0_4px_0_0_var(--color-foreground)]">
      <div className="max-w-6xl mx-auto px-4 h-20 flex items-center justify-between">
        {logoAsLink ? (
          <Link
            to="/"
            className="flex items-center gap-3 text-foreground font-display font-black text-2xl tracking-tighter hover:opacity-80 transition-opacity"
          >
            {brand}
          </Link>
        ) : (
          <div className="flex items-center gap-3 text-foreground font-display font-black text-2xl tracking-tighter">
            {brand}
          </div>
        )}

        <div className="flex items-center gap-3 sm:gap-4">
          <BrutalButton
            variant="ghost"
            size="sm"
            onClick={onToggleTheme}
            title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDarkMode ? <Sun className="w-4 h-4 stroke-[3]" /> : <Moon className="w-4 h-4 stroke-[3]" />}
            {isDarkMode ? "Light" : "Dark"}
          </BrutalButton>
          {actions}
        </div>
      </div>
    </header>
  );
}
