import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { useUserStore } from './stores/useUserStore';
import { BottomNav } from './ui/BottomNav';
import { LoginPage, RegisterPage, WelcomePage } from './pages/AuthPages';
import OnboardingPage from './pages/OnboardingPage';
import HomePage from './pages/HomePage';
import { CookModePage, CookPage, FridgePage, RecipePage } from './pages/CookPages';
import { DiscoverPage, DiscoverResultsPage, PlacePage } from './pages/DiscoverPages';
import { SavedPage, ShoppingListPage } from './pages/SavedPages';
import { LogFollowUpPage } from './pages/LogMeal';
import {
  AccountPage, CommunityLaterPage, DietaryPage, EvolutionPage, FlavorGenomePage, IdentityGenomePage, LearnedPage, MemoryVaultPage, ProfilePage, ReservePage,
} from './pages/ProfilePages';

const NO_NAV = ['/', '/onboarding', '/login', '/register'];

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const authed = useUserStore((s) => s.isAuthenticated && s.onboardingComplete);
  const showNav = authed && !NO_NAV.includes(pathname) && !pathname.endsWith('/cook');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      <a href="#content" className="skip-link">Skip to content</a>
      <div id="content" style={{ paddingBottom: showNav ? 'calc(72px + env(safe-area-inset-bottom))' : undefined }}>{children}</div>
      {showNav && <BottomNav />}
    </>
  );
};

const Protected: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, onboardingComplete } = useUserStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!onboardingComplete) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
};
const P = (el: React.ReactNode) => <Protected>{el}</Protected>;

const App: React.FC = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Layout>
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/home" element={P(<HomePage />)} />
          <Route path="/cook" element={P(<CookPage />)} />
          <Route path="/fridge" element={P(<FridgePage />)} />
          <Route path="/recipe/:recipeId" element={P(<RecipePage />)} />
          <Route path="/recipe/:recipeId/cook" element={P(<CookModePage />)} />
          <Route path="/discover" element={P(<DiscoverPage />)} />
          <Route path="/discover/s/:sessionId" element={P(<DiscoverResultsPage />)} />
          <Route path="/place/:placeId" element={P(<PlacePage />)} />
          <Route path="/saved" element={P(<SavedPage />)} />
          <Route path="/shopping-list" element={P(<ShoppingListPage />)} />
          <Route path="/log/:logId" element={P(<LogFollowUpPage />)} />
          <Route path="/profile" element={P(<ProfilePage />)} />
          <Route path="/profile/learned" element={P(<LearnedPage />)} />
          <Route path="/profile/evolution" element={P(<EvolutionPage />)} />
          <Route path="/profile/memory" element={P(<MemoryVaultPage />)} />
          <Route path="/profile/dietary" element={P(<DietaryPage />)} />
          <Route path="/profile/subscription" element={P(<ReservePage />)} />
          <Route path="/profile/account" element={P(<AccountPage />)} />
          <Route path="/genome/identity" element={P(<IdentityGenomePage />)} />
          <Route path="/genome/flavor" element={P(<FlavorGenomePage />)} />
          <Route path="/community/*" element={P(<CommunityLaterPage />)} />
          {/* Aliases for older links */}
          <Route path="/generate" element={<Navigate to="/cook" replace />} />
          <Route path="/generate/:mood" element={<MoodAlias />} />
          <Route path="/discovery/*" element={<Navigate to="/discover" replace />} />
          <Route path="/favorites" element={<Navigate to="/saved" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  </QueryClientProvider>
);

const MoodAlias: React.FC = () => {
  const mood = useLocation().pathname.split('/').pop();
  return <Navigate to={`/cook?mood=${mood}`} replace />;
};

export default App;
