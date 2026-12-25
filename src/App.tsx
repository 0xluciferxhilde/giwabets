import React from "react";
import { LazyMotion, MotionConfig, domMax } from "framer-motion";
import { useRoute, type Page } from "./lib/router";
import { SessionProvider } from "./lib/session";
import { marketBySlug } from "./lib/markets";
import Header, { MobileNav } from "./components/Header";
import Footer from "./components/Footer";
import Overlays from "./components/Overlays";
import Toasts from "./ui/Toasts";
import Tips from "./ui/Tips";
import HomePage from "./pages/HomePage";
import RoundsPage from "./pages/RoundsPage";
import MarketPage from "./pages/MarketPage";
import PortfolioPage from "./pages/PortfolioPage";
import ActivityPage from "./pages/ActivityPage";
import LeaderboardPage from "./pages/LeaderboardPage";
import MintPage from "./pages/MintPage";
import DocsPage from "./pages/DocsPage";
import PvpPage from "./pages/PvpPage";
import AboutPage from "./pages/AboutPage";
import MissingPage from "./pages/MissingPage";

const TITLES: Record<Exclude<Page, "market">, string> = {
  home: "GiwaBets: guess the next number, for free", rounds: "All open rounds | GiwaBets", portfolio: "My bets | GiwaBets", activity: "Everybody's guesses | GiwaBets",
  leaderboard: "Ranks | GiwaBets", mint: "10,000 free coins | GiwaBets", docs: "How it works | GiwaBets", pvp: "PvP | GiwaBets", about: "How PvP works | GiwaBets", missing: "Page not found | GiwaBets",
};

export default function App() {
  const { page, slug } = useRoute();
  const market = page === "market" ? marketBySlug(slug) : null;
  const title = page === "market" ? (market ? `${market.label} | GiwaBets` : TITLES.missing) : TITLES[page];
  React.useEffect(() => { document.title = title; }, [title]);

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
        <SessionProvider>
          <div className="g-app">
            <Header />
            {page === "home" && <HomePage />}
            {page === "rounds" && <RoundsPage />}
            {page === "market" && (market ? <MarketPage key={market.id} market={market} /> : <MissingPage />)}
            {page === "portfolio" && <PortfolioPage />}
            {page === "activity" && <ActivityPage />}
            {page === "leaderboard" && <LeaderboardPage />}
            {page === "mint" && <MintPage />}
            {page === "docs" && <DocsPage />}
            {page === "pvp" && <PvpPage />}
            {page === "about" && <AboutPage />}
            {page === "missing" && <MissingPage />}
            <Footer />
            <MobileNav />
            <Overlays />
            <Toasts />
            <Tips />
          </div>
        </SessionProvider>
      </MotionConfig>
    </LazyMotion>
  );
}
