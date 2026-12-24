import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './lib/AuthContext.tsx';
import { PublicBuyerCheckoutPage } from './components/PublicBuyerCheckoutPage.tsx';
import './index.css';

const root = createRoot(document.getElementById('root')!);
if (window.location.pathname === '/checkout') {
  root.render(<PublicBuyerCheckoutPage />);
} else {
  root.render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  );
}
