import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Curtain from '../components/fx/Curtain'
import CursorRing from '../components/fx/CursorRing'
import Faq from '../components/landing/Faq'
import Features from '../components/landing/Features'
import FinalCta from '../components/landing/FinalCta'
import Hero from '../components/landing/Hero'
import HowItWorks from '../components/landing/HowItWorks'
import Marquee from '../components/landing/Marquee'
import Privacy from '../components/landing/Privacy'

export default function Landing() {
  const { hash } = useLocation()

  // Links like /#faq from other pages load the page first, so scroll once it has rendered.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])

  return (
    <>
      <Curtain />
      <CursorRing />
      <Hero />
      <HowItWorks />
      <Features />
      <Marquee />
      <Privacy />
      <Faq />
      <FinalCta />
    </>
  )
}
