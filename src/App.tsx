import { useEffect, useState } from 'react';
import DropoffForm from '@/pages/DropoffForm';
import AdminLoginPage from '@/pages/AdminLoginPage';
import AdminPage from '@/pages/AdminPage';
import { getAdminToken } from '@/lib/auth';

type Route = { page: 'form' } | { page: 'admin'; loggedIn: boolean };

function getRoute(): Route {
  const hash = window.location.hash;
  if (hash.startsWith('#/admin')) {
    return { page: 'admin', loggedIn: Boolean(getAdminToken()) };
  }
  return { page: 'form' };
}

export default function App() {
  const [route, setRoute] = useState<Route>(getRoute);

  useEffect(() => {
    const onHashChange = () => setRoute(getRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (route.page === 'admin') {
    return route.loggedIn ? (
      <AdminPage />
    ) : (
      <AdminLoginPage onSuccess={() => setRoute({ page: 'admin', loggedIn: true })} />
    );
  }
  return <DropoffForm />;
}
