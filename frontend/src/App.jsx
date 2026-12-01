import { useEffect, useState } from 'react'
import { apiRequest } from './utils/apiClient'
import Card from './components/common/Card'
import Badge from './components/common/Badge'
import Spinner from './components/common/Spinner'

function App() {
  const [status, setStatus] = useState({ loading: true })

  useEffect(() => {
    apiRequest('/health', { auth: false })
      .then((data) => setStatus({ loading: false, ...data }))
      .catch(() => setStatus({ loading: false, error: true }))
  }, [])

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md" title="Tailoring Management System" subtitle="MERN stack + Tailwind CSS">
        <div className="space-y-3 text-sm">
          {status.loading && <Spinner />}
          {status.error && <Badge variant="red">Backend not reachable - is it running on port 5050?</Badge>}
          {!status.loading && !status.error && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">Backend</span>
                <Badge variant="green">{status.status}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">MongoDB</span>
                <Badge variant={status.database === 'connected' ? 'green' : 'red'}>{status.database}</Badge>
              </div>
            </>
          )}
          <a href="/admin" className="block pt-2 text-blue-600 hover:underline">
            Open the admin panel →
          </a>
          {import.meta.env.DEV && (
            <a href="/dev/components" className="block text-blue-600 hover:underline">
              Browse the reusable components →
            </a>
          )}
        </div>
      </Card>
    </div>
  )
}

export default App
