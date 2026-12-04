import { lazy, Suspense, useEffect, useRef } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import Header from "./components/Header";
import { AuthProvider } from "./lib/auth";
import { flushPendingShares, installShareFlusher } from "./lib/genius";
import { captureReferral, stripReferralParam, trackReferralClick } from "./lib/referral";
import DepartmentBar from "./components/DepartmentBar";
import Footer from "./components/Footer";
import ErrorBoundary from "./components/ErrorBoundary";
import Home from "./pages/Home";
import Product from "./pages/Product";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost";
import Faq from "./pages/Faq";
import Envios from "./pages/Envios";
import Trocas from "./pages/Trocas";

const Account = lazy(() => import("./pages/Account"));

function ScrollToTop() {
  const { pathname } = useLocation();
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function PageLoader() {
  return <p className="mx-auto max-w-7xl px-4 py-20 text-center text-azul-logo">Carregando…</p>;
}

function ReferralTracker() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    installShareFlusher();
    flushPendingShares({ force: true }).catch(() => {});
    const { code } = captureReferral(search);
    stripReferralParam();
    if (code) trackReferralClick();
  }, [pathname, search]);
  return null;
}

function NotFound() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-20 text-center">
      <h1 className="text-2xl font-black text-azul-marinho">Página não encontrada</h1>
      <Link to="/" className="mt-4 inline-block font-semibold text-azul-vibrante hover:underline">
        Voltar para a loja
      </Link>
    </main>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <div className="flex min-h-screen flex-col bg-fundo text-azul-logo">
        <ScrollToTop />
        <ReferralTracker />
        <Header />
        <DepartmentBar />
        <div className="flex-1">
          <ErrorBoundary>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/produto/:slug" element={<Product />} />
              <Route path="/blog" element={<Blog />} />
              <Route path="/blog/:slug" element={<BlogPost />} />
              <Route path="/faq" element={<Faq />} />
              <Route path="/envios" element={<Envios />} />
              <Route path="/trocas" element={<Trocas />} />
              <Route
                path="/minha-conta"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <Account />
                  </Suspense>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </ErrorBoundary>
        </div>
        <Footer />
      </div>
    </AuthProvider>
  );
}
