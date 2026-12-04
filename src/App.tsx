import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppProvider } from './context/AppContext.tsx';
import { RouterProvider, useRouter } from './lib/router.tsx';
import { Layout } from './components/Layout.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { CatalogPage } from './pages/CatalogPage.tsx';
import { ProductDetailPage } from './pages/ProductDetailPage.tsx';
import { OrderPage } from './pages/OrderPage.tsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.tsx';
import { CustomerDashboardPage } from './pages/CustomerDashboardPage.tsx';
import {
  AboutPage,
  ContactPage,
  PrivacyPolicyPage,
  TermsPage,
} from './pages/StaticPages.tsx';
import { AdminPortalPage } from './pages/admin/AdminPortalPage.tsx';

function AppRoutes() {
  const { path } = useRouter();
  const cleanPath = path.replace(/\/+$/, '') || '/';

  if (cleanPath === '/') return <HomePage />;
  if (cleanPath === '/products') return <CatalogPage initialCategory="all" />;
  if (cleanPath === '/offers') return <CatalogPage initialCategory="offers" />;
  if (cleanPath === '/n8n-workflows') return <CatalogPage initialCategory="n8n_workflows" />;
  if (cleanPath === '/website-development')
    return <CatalogPage initialCategory="website_development" />;
  if (cleanPath === '/applications') return <CatalogPage initialCategory="applications" />;
  if (cleanPath === '/presentations') return <CatalogPage initialCategory="presentations" />;

  if (cleanPath.startsWith('/product/')) {
    const slug = decodeURIComponent(cleanPath.slice('/product/'.length));
    return <ProductDetailPage slug={slug} />;
  }

  if (cleanPath === '/order') return <OrderPage />;
  if (cleanPath.startsWith('/order/')) {
    const slug = decodeURIComponent(cleanPath.slice('/order/'.length));
    return <OrderPage initialSlug={slug} />;
  }

  if (cleanPath === '/login') return <LoginPage />;
  if (cleanPath === '/register') return <RegisterPage />;
  if (cleanPath === '/dashboard') return <CustomerDashboardPage initialTab="profile" />;
  if (cleanPath === '/my-orders') return <CustomerDashboardPage initialTab="orders" />;

  if (cleanPath === '/contact') return <ContactPage />;
  if (cleanPath === '/about') return <AboutPage />;
  if (cleanPath === '/privacy-policy') return <PrivacyPolicyPage />;
  if (cleanPath === '/terms') return <TermsPage />;

  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    return <AdminPortalPage />;
  }

  return <HomePage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <RouterProvider>
        <AppProvider>
          <Layout>
            <AppRoutes />
          </Layout>
        </AppProvider>
      </RouterProvider>
    </ErrorBoundary>
  );
}
