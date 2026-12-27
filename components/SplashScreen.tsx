'use client'
import { useEffect, useState } from 'react'
import { DotPattern } from '@/components/ui/dot-pattern'

// Letras de "mylife" (identidade Arcos), uma a uma para entrarem em sequencia.
const LETRAS = [
  <path key="m" d="M5.5 100V50M5.5 71a15.5 15.5 0 0 1 31 0V100M36.5 71a15.5 15.5 0 0 1 31 0V100" />,
  <path key="y" transform="translate(85 0)" d="M5.5 50V78a16.5 16.5 0 0 0 33 0V50M38.5 78V102a16.5 16.5 0 0 1-16.5 16.5H9" />,
  <path key="l" d="M146.5 26V100" />,
  <g key="i"><path d="M170.5 50V100" /><circle cx="170.5" cy="33.5" r="7.5" fill="currentColor" stroke="none" /></g>,
  <path key="f" d="M198.5 100V46.5a14.5 14.5 0 0 1 14.5-14.5H219M186 55.5H218" />,
  <path key="e" transform="translate(221 0)" d="M5.5 75H44.5A19.5 19.5 0 1 0 38.8 88.8" />,
]

/**
 * Abertura: os dois arcos do "m" se desenham, o simbolo desliza para o lado e
 * o nome entra. `aoSair` avisa que comecou a sumir, para o app ja aparecer por
 * baixo. Estilos em globals.css (ABERTURA).
 */
export default function SplashScreen({ aoSair, aoTerminar }: { aoSair: () => void; aoTerminar: () => void }) {
  const [saindo, setSaindo] = useState(false)

  useEffect(() => {
    const sair = setTimeout(() => { setSaindo(true); aoSair() }, 3400)
    const fim = setTimeout(aoTerminar, 4100)
    return () => { clearTimeout(sair); clearTimeout(fim) }
  }, [aoSair, aoTerminar])

  return (
    <div className={`abertura ${saindo ? 'is-saindo' : ''}`}>
      <DotPattern color="rgba(255,255,255,0.5)" opacity={0.3} size={24} fade="center" />
      <div className="abertura-luz" />
      <svg className="abertura-logo" viewBox="0 0 334 100" role="img" aria-label="mylife">
        <g fill="none" stroke="currentColor" strokeWidth="17" strokeLinecap="round">
          <path className="abertura-arco" pathLength={1} d="M17 76V56a16.5 16.5 0 0 1 33 0" />
          <path className="abertura-arco is-segundo" pathLength={1} d="M50 76V40a16.5 16.5 0 0 1 33 0V76" />
        </g>
        <g transform="translate(118 -4.5) scale(.78)" fill="none" stroke="currentColor" strokeWidth="11">
          {LETRAS.map((letra, i) => (
            <g key={i} className="abertura-letra" style={{ animationDelay: `${1.95 + i * 0.075}s` }}>{letra}</g>
          ))}
        </g>
      </svg>
      <span className="abertura-frase">Sua vida em um só lugar</span>
    </div>
  )
}
