import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import App from './App.tsx';
import SavedPlans from './SavedPlans.tsx';
import { ToastProvider } from './components/ui/ToastProvider.tsx';
import { AppStateProvider } from './context/AppStateProvider.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AppStateProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<App />} />
              <Route path="/saved-plans" element={<SavedPlans />} />
            </Routes>
          </BrowserRouter>
        </AppStateProvider>
      </ToastProvider>
    </MotionConfig>
  </StrictMode>,
);
