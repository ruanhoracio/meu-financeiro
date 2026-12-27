'use client'
import { useCallback, useState } from 'react'
import SplashScreen from './SplashScreen'

export default function SplashWrapper({ children }: { children: React.ReactNode }) {
  const [fase, setFase] = useState<'abrindo' | 'saindo' | 'fim'>('abrindo')
  const aoSair = useCallback(() => setFase('saindo'), [])
  const aoTerminar = useCallback(() => setFase('fim'), [])

  return (
    <>
      {fase !== 'abrindo' && children}
      {fase !== 'fim' && <SplashScreen aoSair={aoSair} aoTerminar={aoTerminar} />}
    </>
  )
}
