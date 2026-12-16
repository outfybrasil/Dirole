import React from 'react';
import ReactDOM from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css'; // Tailwind Imports
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { defineCustomElements } from '@ionic/pwa-elements/loader';
import { applyPerfMode } from './services/perfMode';

// Modo leve para aparelhos fracos (antes do primeiro render)
applyPerfMode();

// Logo após os imports
defineCustomElements(window);

// Global Error Handler for known browser-extension & ResizeObserver noise
const suppressError = (error: unknown) => {
  const msg = String(
    (error as { message?: string; reason?: { message?: string } })?.message ||
    (error as { reason?: { message?: string } })?.reason?.message ||
    error ||
    ''
  ).toLowerCase();

  if (
    msg.includes('message channel closed before a response was received') ||
    msg.includes('resizeobserver loop')
  ) {
    return true;
  }
  return false;
};

// Catch Unhandled Promise Rejections (e.g. failed fetches, API timeouts)
window.addEventListener('unhandledrejection', (event) => {
  if (suppressError(event.reason)) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation(); // NUCLEAR OPTION
    return;
  }
});

// Catch Runtime Errors
window.addEventListener('error', (event) => {
  if (suppressError(event.error || event.message)) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation(); // NUCLEAR OPTION
    return;
  }
});

// Service Worker Management
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Only unregister in development to prevent stale cache issues
    // In production, allow Service Workers for offline functionality
    if (import.meta.env.DEV) {
      navigator.serviceWorker.getRegistrations().then(registrations => {
        for (let registration of registrations) {
          registration.unregister();
        }
      }).catch(() => {});
    } else {
      // Production: Register Service Worker with update detection
      navigator.serviceWorker.register('/sw.js')
        .then(reg => {
          console.log('[SW] Registered successfully:', reg.scope);
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                console.log('[SW] New version available.');
              }
            });
          });
        })
        .catch(err => console.error('[SW] Registration failed:', err));
    }
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
