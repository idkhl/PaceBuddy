export function Footer() {
  return (
    <footer className="max-w-6xl mx-auto px-4 pt-4 pb-8 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-foreground/60">
      <span>PaceBuddy — AI Running Coach</span>
      <a
        href="https://www.strava.com"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
      >
        <span>Powered by</span>
        <span className="font-display font-black tracking-wider text-[#FC4C02]">STRAVA</span>
      </a>
    </footer>
  );
}
