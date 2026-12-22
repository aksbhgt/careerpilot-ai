import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import CursorRing from './fx/CursorRing'
import Footer from './Footer'
import Navbar from './Navbar'

export default function Layout() {
  const { pathname, hash } = useLocation()

  // A new page starts at the top. Links with a #section are scrolled by the page itself.
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0)
  }, [pathname, hash])

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>
      <CursorRing />
      <Navbar />
      <main id="main" className="flex-1">
        {/* Opacity only: a transform here would break the fixed intro curtain on the landing page. */}
        <motion.div key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
          <Outlet />
        </motion.div>
      </main>
      <Footer />
    </div>
  )
}
