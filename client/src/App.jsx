import { TvPage } from './pages/TvPage.jsx';
import { HostPage } from './pages/HostPage.jsx';
import { RemotePage } from './pages/RemotePage.jsx';

export function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';

  if (path === '/tv') {
    return <TvPage />;
  }
  if (path === '/host') {
    return <HostPage />;
  }
  return <RemotePage />;
}

export default App;
