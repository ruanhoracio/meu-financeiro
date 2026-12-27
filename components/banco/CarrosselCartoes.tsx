'use client'
import { useCallback, useEffect, useRef } from 'react'

// Seletor de cartoes em cilindro 3D vertical.
//
// O cartao do centro e o selecionado; os vizinhos ficam acima e abaixo,
// virados de costas, e somem pelas bordas. Cada cartao tem espessura real
// (camadas empilhadas no eixo Z), frente e verso, e o do centro inclina
// acompanhando o cursor com inercia.
//
// A posicao de todos sai de uma unica variavel continua, `progresso`, que
// persegue o indice escolhido. Tudo e aplicado direto no DOM dentro de um
// requestAnimationFrame: o React so e avisado quando a selecao muda.

export type CartaoDoCarrossel = {
  id: string
  /** tema visual: define as cores em globals.css (.cartao3d[data-tema]) */
  tema: 'credito' | 'conta' | 'pix'
  rotulo: string
  /** linha pequena embaixo, na frente */
  detalhe: string
  /** numero mascarado e titular, no verso */
  numero: string
  titular: string
}

type Props = {
  cartoes: CartaoDoCarrossel[]
  selecionado: number
  aoSelecionar: (indice: number) => void
}

const PERSPECTIVA = 1350
const ESPESSURA = [-1.47, -0.73, 0, 0.73, 1.47]
const PROPORCAO = 1.5925 // cartao de credito padrao
const FOLGA = 36

const suave = (t: number) => t * t * (3 - 2 * t)

export default function CarrosselCartoes({ cartoes, selecionado, aoSelecionar }: Props) {
  const n = cartoes.length
  const palco = useRef<HTMLDivElement>(null)
  const eixo = useRef<HTMLDivElement>(null)
  const refs = useRef<(HTMLDivElement | null)[]>([])

  // estado da animacao, fora do React
  const anim = useRef({
    progresso: selecionado,
    alvo: selecionado,
    mouseX: 0, mouseY: 0, alvoX: 0, alvoY: 0,
    cardW: 220, cardH: 138, altura: 440,
    arrastando: false, toque: false, inicioX: 0, inicioY: 0, inicioProgresso: 0, moveu: false,
    semMovimento: false,
  })

  // selecao vinda de fora (abas): gira pelo caminho mais curto
  useEffect(() => {
    const a = anim.current
    const atual = ((Math.round(a.alvo) % n) + n) % n
    if (atual === selecionado) return
    let delta = selecionado - atual
    if (delta > n / 2) delta -= n
    if (delta < -n / 2) delta += n
    a.alvo = Math.round(a.alvo) + delta
  }, [selecionado, n])

  const avisar = useCallback((alvo: number) => {
    aoSelecionar(((Math.round(alvo) % n) + n) % n)
  }, [aoSelecionar, n])

  useEffect(() => {
    const a = anim.current
    a.semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const medir = () => {
      const el = palco.current
      if (!el) return
      const largura = el.clientWidth
      a.altura = el.clientHeight
      // o cartao do centro fica ~1,42x maior pela perspectiva (z = 400)
      a.cardW = Math.round(Math.min(236, Math.max(168, largura * 0.5)))
      a.cardH = Math.round(a.cardW / PROPORCAO)
      if (eixo.current) {
        eixo.current.style.width = `${a.cardW}px`
        eixo.current.style.height = `${a.cardH}px`
        eixo.current.style.fontSize = `${(a.cardW / 22).toFixed(2)}px` // medidas internas em em
      }
    }
    medir()
    const observador = new ResizeObserver(medir)
    if (palco.current) observador.observe(palco.current)

    const aoMover = (e: PointerEvent) => {
      const el = palco.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2)
      const y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2)
      a.alvoX = Math.max(-1, Math.min(1, x))
      a.alvoY = Math.max(-1, Math.min(1, y))
      if (a.arrastando) {
        // no toque o gesto vertical e da rolagem da pagina: gira na horizontal
        const dy = a.toque ? a.inicioX - e.clientX : e.clientY - a.inicioY
        if (Math.abs(dy) > 6) a.moveu = true
        // o proximo cartao fica acima: arrastar para baixo traz ele ao centro
        a.alvo = a.inicioProgresso + dy / (a.cardH + FOLGA)
        a.progresso = a.alvo
      }
    }
    const aoSoltar = () => {
      if (!a.arrastando) return
      a.arrastando = false
      a.alvo = Math.round(a.alvo)
      avisar(a.alvo)
    }
    const aoSair = () => { a.alvoX = 0; a.alvoY = 0 }

    window.addEventListener('pointermove', aoMover)
    window.addEventListener('pointerup', aoSoltar)
    window.addEventListener('pointercancel', aoSoltar)
    document.addEventListener('mouseleave', aoSair)

    let quadro = 0
    const desenhar = () => {
      // inercia: o valor atual persegue o alvo
      const k = a.semMovimento ? 1 : 0.09
      if (!a.arrastando) a.progresso += (a.alvo - a.progresso) * k
      a.mouseX += (a.alvoX - a.mouseX) * 0.08
      a.mouseY += (a.alvoY - a.mouseY) * 0.08

      const { cardH, altura } = a
      const meio = n / 2

      for (let i = 0; i < n; i++) {
        const el = refs.current[i]
        if (!el) continue

        // distancia circular ate o centro, em [-n/2, n/2]
        let d = i - a.progresso
        while (d > meio) d -= n
        while (d < -meio) d += n
        const abs = Math.abs(d)
        const sinal = Math.sign(d)

        let y: number, z: number, rot: number, fora = false
        if (abs <= 1) {
          // centro -> vizinho: sobe/desce, recua e vira de costas
          const t = suave(abs)
          y = t * (cardH + FOLGA)
          z = 400 + t * (220 - 400)
          rot = t * 132
        } else {
          // vizinho -> fora do palco. Com poucos cartoes a volta se fecha em
          // n/2, entao ali ele ja precisa estar invisivel.
          const t = suave(Math.min((abs - 1) / Math.max(meio - 1, 0.5), 1))
          const zFim = -250
          const escala = PERSPECTIVA / (PERSPECTIVA - zFim)
          const yFim = (altura / 2 + 90) / escala + cardH / 2
          y = (cardH + FOLGA) + t * (yFim - (cardH + FOLGA))
          z = 220 + t * (zFim - 220)
          rot = 132 + t * (195 - 132)
          fora = t > 0.97
        }

        const centro = Math.max(0, 1 - abs) // 1 no centro, 0 nos vizinhos
        const inclinaX = a.semMovimento ? 0 : -a.mouseY * 12 * centro
        const inclinaY = a.semMovimento ? 0 : a.mouseX * 15 * centro

        // Some pela borda do palco (que tem mascara), nunca por opacity:
        // opacity < 1 num elemento 3D achata as faces.
        el.style.zIndex = String(Math.round(z))
        el.style.visibility = fora ? 'hidden' : 'visible'
        el.style.transform =
          `translateY(${(-sinal * y).toFixed(2)}px) translateZ(${z.toFixed(2)}px) ` +
          `rotateX(${(-sinal * rot + inclinaX).toFixed(2)}deg) rotateY(${inclinaY.toFixed(2)}deg) rotateZ(-3deg)`
        // brilho que acompanha o cursor, so no cartao do centro
        el.style.setProperty('--brilho-x', `${50 + a.mouseX * 35}%`)
        el.style.setProperty('--brilho-y', `${50 + a.mouseY * 35}%`)
        el.style.setProperty('--brilho', (centro * 0.55).toFixed(3))
        el.dataset.centro = abs < 0.5 ? 'sim' : 'nao'
      }
      quadro = requestAnimationFrame(desenhar)
    }
    quadro = requestAnimationFrame(desenhar)

    return () => {
      cancelAnimationFrame(quadro)
      observador.disconnect()
      window.removeEventListener('pointermove', aoMover)
      window.removeEventListener('pointerup', aoSoltar)
      window.removeEventListener('pointercancel', aoSoltar)
      document.removeEventListener('mouseleave', aoSair)
    }
  }, [n, avisar])

  const girar = (passos: number) => {
    const a = anim.current
    a.alvo = Math.round(a.alvo) + passos
    avisar(a.alvo)
  }

  const aoPressionar = (e: React.PointerEvent) => {
    const a = anim.current
    a.arrastando = true
    a.moveu = false
    a.toque = e.pointerType === 'touch'
    a.inicioX = e.clientX
    a.inicioY = e.clientY
    a.inicioProgresso = a.progresso
  }

  // clique em um vizinho traz ele para o centro (se nao foi um arraste)
  const aoClicar = (i: number) => {
    const a = anim.current
    if (a.moveu) return
    const atual = ((Math.round(a.alvo) % n) + n) % n
    let delta = i - atual
    if (delta > n / 2) delta -= n
    if (delta < -n / 2) delta += n
    if (delta !== 0) girar(delta)
  }

  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); girar(1) }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); girar(-1) }
  }

  return (
    <div
      ref={palco}
      className="carrossel3d"
      role="listbox"
      aria-label="Escolher cartão"
      aria-activedescendant={`cartao-${cartoes[selecionado]?.id}`}
      tabIndex={0}
      onPointerDown={aoPressionar}
      onKeyDown={aoTeclar}
    >
      <div ref={eixo} className="carrossel3d-eixo">
        {cartoes.map((c, i) => (
          <div
            key={c.id}
            id={`cartao-${c.id}`}
            ref={el => { refs.current[i] = el }}
            className="cartao3d"
            data-tema={c.tema}
            role="option"
            aria-selected={i === selecionado}
            aria-label={c.rotulo}
            onClick={() => aoClicar(i)}
          >
            {ESPESSURA.map((z, camada) => {
              const frente = camada === ESPESSURA.length - 1
              const verso = camada === 0

              if (!frente && !verso) {
                return <div key={camada} className="cartao3d-miolo" style={{ transform: `translateZ(${z}px)` }} />
              }

              if (frente) {
                return (
                  <div key={camada} className="cartao3d-face" style={{ transform: `translateZ(${z}px)` }}>
                    <div className="cartao3d-fundo" aria-hidden="true"><i /><i /><i /></div>
                    <div className="cartao3d-brilho" aria-hidden="true" />
                    <svg className="cartao3d-chip" viewBox="0 0 60 60" fill="none" aria-hidden="true">
                      <defs>
                        <linearGradient id={`chip-${c.id}`} x1="30" y1="8" x2="30" y2="52" gradientUnits="userSpaceOnUse">
                          <stop stopColor="#fff" /><stop offset="1" stopColor="#9a9a9a" />
                        </linearGradient>
                      </defs>
                      <path
                        fillRule="evenodd" clipRule="evenodd" fill={`url(#chip-${c.id})`}
                        d="M20 8H40V14a2 2 0 0 0 2 2H59V24H42a2 2 0 0 0-2 2V52H20V8ZM18 8H8a7 7 0 0 0-6.92 6H18V8ZM1 16v8h17v-8H1Zm0 10v8h17v-8H1Zm0 10v8h17v-8H1Zm.08 10A7 7 0 0 0 8 52h10v-6H1.08ZM42 14V8h10a7 7 0 0 1 6.92 6H42Zm17 12H42v8h17v-8Zm0 10H42v8h17v-8Zm-7 16H42v-6h16.92A7 7 0 0 1 52 52Z"
                      />
                    </svg>
                    <span className="cartao3d-marca">nubank</span>
                    <span className="cartao3d-rotulo">
                      <b>{c.rotulo}</b>
                      <small>{c.detalhe}</small>
                    </span>
                    <span className="cartao3d-bandeira" aria-hidden="true"><i /><i /></span>
                  </div>
                )
              }

              return (
                <div key={camada} className="cartao3d-face cartao3d-verso" style={{ transform: `translateZ(${z}px) rotateX(180deg)` }}>
                  <div className="cartao3d-fundo cartao3d-fundo-verso" aria-hidden="true"><i /><i /><i /></div>
                  <div className="cartao3d-tarja" aria-hidden="true" />
                  <span className="cartao3d-dados">
                    <b>{c.numero}</b>
                    <small>{c.titular} · {c.rotulo}</small>
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
