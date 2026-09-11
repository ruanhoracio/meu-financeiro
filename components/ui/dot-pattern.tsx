'use client'
import { useId } from 'react'
import type { CSSProperties, SVGProps } from 'react'

// Textura de fundo com grade de pontos. Portado de um componente Tailwind:
// o `cn` e a classe de mask viraram props, o resto e SVG puro.
//
// `fade` controla onde a textura some, via mask-image:
//   'center' — visivel no meio, esvai para as bordas
//   'top'    — visivel em cima, esvai para baixo
//   'right'  — visivel a direita, esvai para a esquerda
//   'none'   — sem mascara
//   ou uma string CSS de mask-image customizada.

type Fade = 'center' | 'top' | 'right' | 'none' | (string & {})

type DotPatternProps = {
  /** espacamento entre pontos, em px */
  size?: number
  /** raio de cada ponto, em px */
  radius?: number
  /** cor dos pontos (qualquer valor CSS) */
  color?: string
  /** opacidade do conjunto, 0 a 1 */
  opacity?: number
  fade?: Fade
  className?: string
  style?: CSSProperties
} & Omit<SVGProps<SVGSVGElement>, 'mask' | 'opacity' | 'color'>

const FADES: Record<string, string> = {
  center: 'radial-gradient(ellipse 55% 60% at 50% 50%, #000 0%, transparent 100%)',
  top:    'linear-gradient(180deg, #000 0%, transparent 85%)',
  right:  'radial-gradient(ellipse 70% 90% at 100% 50%, #000 0%, transparent 100%)',
}

export function DotPattern({
  size = 18,
  radius = 1,
  color = 'currentColor',
  opacity = 1,
  fade = 'center',
  className,
  style,
  ...props
}: DotPatternProps) {
  const id = useId()
  const mask = fade === 'none' ? undefined : (FADES[fade] ?? fade)

  return (
    <svg
      aria-hidden="true"
      className={['dot-pattern', className].filter(Boolean).join(' ')}
      style={{
        opacity,
        maskImage: mask,
        WebkitMaskImage: mask,
        ...style,
      }}
      {...props}
    >
      <defs>
        <pattern
          id={id}
          width={size}
          height={size}
          patternUnits="userSpaceOnUse"
          patternContentUnits="userSpaceOnUse"
        >
          <circle cx={radius} cy={radius} r={radius} fill={color} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" strokeWidth={0} fill={`url(#${id})`} />
    </svg>
  )
}
