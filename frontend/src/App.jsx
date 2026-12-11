import { Link, Route, Routes } from 'react-router-dom'

// Temporary placeholder pages. The real landing page arrives in Step 3.
function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 text-slate-900">
      <div className="text-center">
        <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-medium text-white">
          Scaffold OK
        </span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">CareerPilot AI</h1>
        <p className="mt-2 text-slate-600">React, Tailwind and the router are working.</p>
      </div>
    </main>
  )
}

function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-white px-4 text-slate-900">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link to="/" className="text-indigo-600 underline">
        Back to home
      </Link>
    </main>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
