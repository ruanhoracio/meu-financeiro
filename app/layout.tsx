import type { Metadata, Viewport } from 'next'
import './globals.css'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { AuthProvider } from '@/contexts/AuthContext'
import { HideValuesProvider } from '@/contexts/HideValuesContext'
import { MonthProvider } from '@/contexts/MonthContext'
import SplashWrapper from '@/components/SplashWrapper'

// [largura, altura, densidade] dos iPhones: o iOS so mostra a tela de abertura
// quando a imagem tem o tamanho exato do aparelho. Arquivos em public/abertura.
const IPHONES = [
  [375, 667, 2],
  [414, 896, 2],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
]

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover', // usa a tela toda; os recuos ficam em globals.css (CELULAR)
  themeColor: '#0A1F3B',
}

export const metadata: Metadata = {
  title: 'mylife',
  description: 'mylife — sua vida em um só lugar.',
  keywords: 'finanças pessoais, controle financeiro, orçamento, gastos, metas, mylife',
  icons: {
    icon: '/logo.svg',
    apple: '/icons/icon-180x180.png',
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'mylife',
    startupImage: IPHONES.map(([l, a, d]) => ({
      url: `/abertura/${l * d}x${a * d}.png`,
      media: `(device-width: ${l}px) and (device-height: ${a}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)`,
    })),
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>
        <SplashWrapper>
          <ThemeProvider>
            <AuthProvider>
              <MonthProvider>
                <HideValuesProvider>
                  {children}
                </HideValuesProvider>
              </MonthProvider>
            </AuthProvider>
          </ThemeProvider>
        </SplashWrapper>
      </body>
    </html>
  )
}
