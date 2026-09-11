'use client'
import { useEffect, useState } from 'react'
import { DotPattern } from '@/components/ui/dot-pattern'

export default function SplashScreen({ onFinish }: { onFinish: () => void }) {
  const [fadeOut, setFadeOut] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setFadeOut(true), 3500)
    const end = setTimeout(() => onFinish(), 4200)
    return () => { clearTimeout(timer); clearTimeout(end) }
  }, [onFinish])

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'radial-gradient(ellipse 60% 70% at 12% 0%, rgba(46,76,118,0.55) 0%, transparent 60%), radial-gradient(ellipse 50% 60% at 95% 8%, rgba(30,58,95,0.5) 0%, transparent 60%), radial-gradient(ellipse 70% 80% at 100% 100%, rgba(2,22,42,0.85) 0%, transparent 55%), radial-gradient(ellipse 50% 60% at 5% 100%, rgba(46,76,118,0.4) 0%, transparent 55%), linear-gradient(135deg, #0A1F3B 0%, #02162A 100%)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      overflow: 'hidden',
      opacity: fadeOut ? 0 : 1,
      transition: 'opacity 0.7s cubic-bezier(0.16, 1, 0.3, 1)',
    }}>
      <style>{`
        @keyframes pulse-bg {
          0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.3; }
          50% { transform: translate(-50%, -50%) scale(1.15); opacity: 0.5; }
        }
        @keyframes letter-in {
          0% { transform: translateY(40px); opacity: 0; filter: blur(6px); }
          60% { transform: translateY(-5px); opacity: 1; filter: blur(0); }
          100% { transform: translateY(0); opacity: 1; filter: blur(0); }
        }
        @keyframes zoom-slow {
          from { transform: scale(1); }
          to { transform: scale(1.08); }
        }
        @keyframes rule-grow {
          0%, 20% { transform: scaleX(0); opacity: 0; }
          100% { transform: scaleX(1); opacity: 1; }
        }
        @keyframes tagline-in {
          from { opacity: 0; letter-spacing: 0.5em; }
          to { opacity: 1; letter-spacing: 0.32em; }
        }
      `}</style>

      <DotPattern color="rgba(255,255,255,0.5)" opacity={0.35} size={24} fade="center" />

      <div style={{
        position: 'absolute', top: '50%', left: '50%',
        width: 560, height: 560, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(167,190,221,0.10) 0%, transparent 70%)',
        animation: 'pulse-bg 4s ease-in-out infinite',
      }} />

      <div style={{
        position: 'absolute', top: '50%', left: '50%',
        width: 220, height: 220, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(255,255,255,0.10) 0%, transparent 60%)',
        animation: 'pulse-bg 3s ease-in-out infinite',
        animationDelay: '0.5s',
      }} />

      <div style={{
        animation: 'zoom-slow 4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18,
      }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center' }}>
          {'meufinanceiro'.split('').map((char, i) => (
            <span key={i} style={{
              fontFamily: "'Geist', system-ui, sans-serif",
              fontSize: 'clamp(2.5rem, 8vw, 4.5rem)',
              fontWeight: i < 3 ? 300 : 600,
              color: '#FFFFFF',
              letterSpacing: '-0.025em',
              display: 'inline-block',
              animation: `letter-in 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) ${0.2 + i * 0.09}s both`,
            }}>
              {char}
            </span>
          ))}
        </div>

        <div style={{
          width: 'min(320px, 60vw)', height: 1,
          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)',
          animation: 'rule-grow 1.2s cubic-bezier(0.16, 1, 0.3, 1) 1.4s both',
        }} />

        <span style={{
          fontFamily: "'Geist Mono', ui-monospace, monospace",
          fontSize: '0.6875rem',
          fontWeight: 500,
          textTransform: 'uppercase',
          letterSpacing: '0.32em',
          color: 'rgba(255,255,255,0.55)',
          animation: 'tagline-in 1s cubic-bezier(0.16, 1, 0.3, 1) 1.8s both',
        }}>
          Finanças do casal
        </span>
      </div>
    </div>
  )
}
