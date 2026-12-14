import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PageLoader } from './components/ui';
import { SiteLayout } from './components/site/SiteLayout';
import Home from './pages/site/Home';
import MenuPage from './pages/site/Menu';
import Reservations from './pages/site/Reservations';
import { EventDetail, EventsPage } from './pages/site/Events';
import Gallery from './pages/site/Gallery';
import Contact from './pages/site/Contact';
import { NotFound, Privacy } from './pages/site/Static';

// Admin is code-split so the public site stays light.
const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes'));

export default function App() {
  return (
    <Routes>
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={<div className="min-h-screen bg-ink"><PageLoader label="Loading dashboard" /></div>}>
            <AdminRoutes />
          </Suspense>
        }
      />
      <Route element={<SiteLayout />}>
        <Route index element={<Home />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="menu/:slug" element={<MenuPage />} />
        <Route path="reservations" element={<Reservations />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="events/:slug" element={<EventDetail />} />
        <Route path="gallery" element={<Gallery />} />
        <Route path="contact" element={<Contact />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
