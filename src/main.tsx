import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void updateSW(true);
  },
  onRegisterError(error) {
    console.warn('[PWA] Service worker registration failed:', error);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
