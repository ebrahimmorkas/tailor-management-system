import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import './index.css'
import AdminApp from './admin/AdminApp.jsx'
import AdminAuthProvider from './admin/features/login/context/AuthProvider'
import { ToastProvider } from './components/common/Toast'
import ServerErrorScreen from './components/common/ServerErrorScreen'
import ErrorBoundary, { GlobalErrorListener } from './components/common/ErrorBoundary'
import NotFoundPage from './client/components/errors/NotFoundPage'

// / opens the admin panel; every admin page lives at /admin/<page path>.
// Development only: /dev/components shows every reusable component's demo.
const ComponentGallery = import.meta.env.DEV ? lazy(() => import('./dev/ComponentGallery.jsx')) : null

const NotFound = () => {
  const navigate = useNavigate()
  return <NotFoundPage onGoHome={() => navigate('/admin')} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      {/* Errors nobody handled (a failed promise, a script error) still show a clear message. */}
      <GlobalErrorListener />
      {/* Full-page error for any request that failed on the server (backend logException). */}
      <ServerErrorScreen homePath="/admin">
        <ErrorBoundary fullScreen homePath="/admin">
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Navigate to="/admin" replace />} />
              <Route
                path="/admin/*"
                element={(
                  <AdminAuthProvider>
                    <AdminApp />
                  </AdminAuthProvider>
                )}
              />
              {ComponentGallery && (
                <Route
                  path="/dev/components"
                  element={(
                    <Suspense fallback={null}>
                      <ComponentGallery />
                    </Suspense>
                  )}
                />
              )}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </ErrorBoundary>
      </ServerErrorScreen>
    </ToastProvider>
  </StrictMode>,
)
