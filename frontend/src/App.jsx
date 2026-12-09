
import React, { useEffect, Suspense, lazy } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';

// Layout
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';

// Eager Home Page for instant initial render; lazy-load secondary/admin routes
import Home from './pages/Home';
const GalleryPage = lazy(() => import('./pages/GalleryPage'));
const AdminLogin = lazy(() => import('./components/admin/AdminLogin'));
const Dashboard = lazy(() => import('./components/admin/Dashboard'));

// Secure Route Layer
import PrivateRoute from './components/PrivateRoute';
import { AuthProvider } from './context/AuthContext';

// UI
import ScrollToTop from './components/ui/ScrollToTop';
import Loading from './components/ui/Loading';
import SEO from './components/seo/SEO';

// Wrapper to handle scroll to top on route change
const PageWrapper = ({ children }) => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return children;
};

function App() {
  return (
    <AuthProvider>
      <div className="bg-white font-sans text-gray-700 overflow-x-hidden">
        <SEO />
        <Header />
        <main>
          <PageWrapper>
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/gallery" element={<GalleryPage />} />

                {/* Secret Admin Routes */}
                <Route path="/sti-secure-portal" element={<AdminLogin />} />
                <Route element={<PrivateRoute />}>
                  <Route path="/sti-admin-dashboard" element={<Dashboard />} />
                </Route>
              </Routes>
            </Suspense>
          </PageWrapper>
        </main>
        <Footer />
        <ScrollToTop />
      </div>
    </AuthProvider>
  );
}

export default App;