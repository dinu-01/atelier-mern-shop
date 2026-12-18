import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'react-hot-toast';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/playfair-display/400.css';
import '@fontsource/playfair-display/500.css';
import './styles/index.css';
import App from './App';
import { store } from './store';
import { ConfirmProvider } from './components/common/ui';
import ErrorBoundary from './components/common/ErrorBoundary';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <MotionConfig reducedMotion="user">
          <ErrorBoundary>
            <ConfirmProvider>
              <App />
            </ConfirmProvider>
          </ErrorBoundary>
          <Toaster position="top-center" toastOptions={{ style: { borderRadius: 0, fontSize: 14 } }} />
        </MotionConfig>
      </BrowserRouter>
    </Provider>
  </React.StrictMode>,
);
