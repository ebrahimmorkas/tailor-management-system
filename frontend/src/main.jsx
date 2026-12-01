import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import AdminApp from './admin/AdminApp.jsx'
import AdminAuthProvider from './admin/features/login/context/AuthProvider'
import { ToastProvider } from './components/common/Toast'
import ServerErrorScreen from './components/common/ServerErrorScreen'

// No router yet - the admin panel lives behind /admin, everything else is
// the customer-facing side (for now a status page).
const path = window.location.pathname
const isAdminRoute = path.startsWith('/admin')

// Development only: /dev/components shows every reusable component's demo.
const ComponentGallery = import.meta.env.DEV ? lazy(() => import('./dev/ComponentGallery.jsx')) : null
const isComponentGallery = !!ComponentGallery && path.startsWith('/dev/components')

const Root = () => {
  if (isComponentGallery) {
    return (
      <Suspense fallback={null}>
        <ComponentGallery />
      </Suspense>
    )
  }
  if (isAdminRoute) {
    return (
      <AdminAuthProvider>
        <AdminApp />
      </AdminAuthProvider>
    )
  }
  return <App />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      {/* Full-page error for any request that failed on the server (backend logException). */}
      <ServerErrorScreen homePath={isAdminRoute ? '/admin' : '/'}>
        <Root />
      </ServerErrorScreen>
    </ToastProvider>
  </StrictMode>,
)
