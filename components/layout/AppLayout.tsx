'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/contexts/ThemeContext'
import { useHideValues } from '@/contexts/HideValuesContext'
import { useMonth } from '@/contexts/MonthContext'
import {
  LayoutDashboard, CreditCard, Tag, Clock,
  PiggyBank, FileBarChart, LogOut,
  Moon, Sun, Menu, X, ChevronLeft, ChevronRight,
  UserCog, Briefcase, WalletCards, Wallet, ChevronDown,
  Sunrise, ListChecks, CalendarDays, StickyNote, CalendarCheck,
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { Logo } from '@/components/Marca'
import { supabase } from '@/lib/supabase'
import { formatMonth } from '@/lib/utils'
import SenhaForteObrigatoria from '@/components/SenhaForteObrigatoria'
import { useConexaoBanco, ConexaoBanner } from '@/components/ConexaoBanco'

// Areas do mylife. Meu dia e so do Ruan (a API recusa o outro perfil).
const meuDia = [
  { href: '/hoje',    icon: Sunrise,      label: 'Hoje' },
  { href: '/tarefas', icon: ListChecks,   label: 'Tarefas' },
  { href: '/agenda',  icon: CalendarDays, label: 'Agenda' },
  { href: '/notas',   icon: StickyNote,   label: 'Notas' },
]

const financeiro = [
  { href: '/dashboard',       icon: LayoutDashboard, label: 'Dashboard' },
  // banco de cada perfil, lido pelo Open Finance
  { href: '/nubank',          icon: WalletCards,      label: 'Meu Nubank' },
  { href: '/contas',          icon: CreditCard,       label: 'Contas & Lançamentos' },
  { href: '/freelas',         icon: Briefcase,        label: 'Freelas' },
  { href: '/categorias',      icon: Tag,              label: 'Categorias' },
  { href: '/historico',       icon: Clock,            label: 'Histórico' },
  { href: '/cofrinhos',       icon: PiggyBank,        label: 'Cofrinhos de Metas' },
  { href: '/resumo',          icon: FileBarChart,     label: 'Resumo do Mês' },
]

// Barra de baixo no celular: o que mais se usa. O resto fica em Menu.
const atalhos = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Início' },
  { href: '/nubank',    icon: WalletCards,     label: 'Nubank' },
  { href: '/contas',    icon: CreditCard,      label: 'Contas' },
  { href: '/freelas',   icon: Briefcase,       label: 'Freelas' },
]

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { user, signOut, currentView, setCurrentView } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { hidden, toggleHidden } = useHideValues()
  const { mes, ano, setMonth } = useMonth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [financeiroAberto, setFinanceiroAberto] = useState(true)
  const [diaAberto, setDiaAberto] = useState(true)
  const noDia = meuDia.some(i => i.href === pathname)
  const noFinanceiro = financeiro.some(i => i.href === pathname)
  const conexao = useConexaoBanco()
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!user) { setAvatarUrl(null); return }
    supabase
      .from('perfis')
      .select('avatar_url')
      .eq('dono', user.dono)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.avatar_url) setAvatarUrl(data.avatar_url)
      })
  }, [user])

  // Luz que segue o cursor na borda dos cards (ver EFEITOS em globals.css).
  useEffect(() => {
    if (!window.matchMedia('(hover: hover)').matches) return
    const mover = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.<HTMLElement>('.kpi-card, .summary-card, .cofrinho-card, .nb-card')
      if (!card) return
      const r = card.getBoundingClientRect()
      card.style.setProperty('--mx', `${e.clientX - r.left}px`)
      card.style.setProperty('--my', `${e.clientY - r.top}px`)
    }
    window.addEventListener('pointermove', mover, { passive: true })
    return () => window.removeEventListener('pointermove', mover)
  }, [])

  const prevMonth = () => {
    if (mes === 1) setMonth(12, ano - 1)
    else setMonth(mes - 1, ano)
  }

  const nextMonth = () => {
    if (mes === 12) setMonth(1, ano + 1)
    else setMonth(mes + 1, ano)
  }

  const showViewSwitcher = !['/categorias', '/cofrinhos', '/perfil'].includes(pathname)

  const viewLabels = {
    eu:       user?.dono === 'eu' ? (user?.nome || 'Ruan') : 'Ruan',
    esposa:   user?.dono === 'esposa' ? (user?.nome || 'Karol') : 'Karol',
    conjunto: 'Conjunto (Ruan & Karol)',
  }

  return (
    <div className="app-layout">
      <SenhaForteObrigatoria />
      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
            zIndex: 99, backdropFilter: 'blur(2px)'
          }}
        />
      )}

      <aside className={`app-sidebar ${sidebarOpen ? 'open' : ''}`}>
<div className="sidebar-logo">
          <div className="sidebar-logo-brand">
            <Logo altura={30} />
          </div>
          <button
            className="btn btn-ghost btn-icon sidebar-close-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fechar menu"
            style={{ marginLeft: 'auto' }}
          >
            <X size={16} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Navegação principal">
          {user?.dono === 'eu' && (
            <>
              <button
                className={`nav-area ${noDia ? 'is-atual' : ''}`}
                aria-expanded={diaAberto}
                onClick={() => setDiaAberto(v => !v)}
              >
                <CalendarCheck size={18} />
                Meu dia
                <ChevronDown size={16} className="nav-area-seta" />
              </button>
              {diaAberto && (
                <div className="nav-sub">
                  {meuDia.map(item => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`nav-item ${pathname === item.href ? 'active' : ''}`}
                      onClick={() => setSidebarOpen(false)}
                    >
                      <item.icon size={17} className="nav-icon" />
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}
          <button
            className={`nav-area ${noFinanceiro ? 'is-atual' : ''}`}
            aria-expanded={financeiroAberto}
            onClick={() => setFinanceiroAberto(v => !v)}
          >
            <Wallet size={18} />
            Meu Financeiro
            <ChevronDown size={16} className="nav-area-seta" />
          </button>
          {financeiroAberto && (
            <div className="nav-sub">
              {financeiro.map(item => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-item ${pathname === item.href ? 'active' : ''}`}
                  onClick={() => setSidebarOpen(false)}
                >
                  <item.icon size={17} className="nav-icon" />
                  {item.label}
                </Link>
              ))}
            </div>
          )}
          <Link
            href="/perfil"
            className={`nav-item ${pathname === '/perfil' ? 'active' : ''}`}
            onClick={() => setSidebarOpen(false)}
          >
            <UserCog size={18} className="nav-icon" />
            Meu Perfil & Salário
          </Link>
        </nav>

        <div className="sidebar-footer">
          <div className="user-info" style={{ marginBottom: '0.75rem' }}>
{avatarUrl ? (
              <img
                src={avatarUrl}
                alt={user?.nome}
                style={{
                  width: 36, height: 36,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  marginBottom: '0.5rem',
                  flexShrink: 0,
                }}
              />
            ) : (
              <div style={{
                width: 36, height: 36,
                background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-hover))',
                borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'white', fontWeight: 700, fontSize: '0.875rem',
                marginBottom: '0.5rem',
                flexShrink: 0,
              }}>
                {user?.nome?.[0]?.toUpperCase() || 'U'}
              </div>
            )}
            <div>
              <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-text)' }}>
                {user?.nome}
              </div>
              <Link href="/perfil" style={{ fontSize: '0.7rem', color: 'var(--color-primary)', textDecoration: 'none' }}>
                Editar perfil →
              </Link>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              id="btn-toggle-theme"
              onClick={toggleTheme}
              className="btn btn-ghost btn-sm flex-1"
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              {theme === 'dark' ? 'Claro' : 'Escuro'}
            </button>
            <button
              id="btn-logout"
              onClick={signOut}
              className="btn btn-ghost btn-icon"
              title="Sair"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="app-main">
        <header className="app-header">
          <button
            className="btn btn-ghost btn-icon sidebar-toggle"
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu size={20} />
          </button>

          {/* mes e perfil sao filtros das financas */}
          {noDia ? <span className="header-area">Meu dia</span> : <div className="month-selector">
            <button onClick={prevMonth} className="month-btn" aria-label="Mês anterior">
              <ChevronLeft size={16} />
            </button>
            <span className="month-label">{formatMonth(mes, ano)}</span>
            <button onClick={nextMonth} className="month-btn" aria-label="Próximo mês">
              <ChevronRight size={16} />
            </button>
          </div>}

          {showViewSwitcher && !noDia && (
            <div className="view-switcher" role="group" aria-label="Selecionar visão">
              {(['eu', 'esposa', 'conjunto'] as const).map(v => (
                <button
                  key={v}
                  id={`view-tab-${v}`}
                  className={`view-tab ${currentView === v ? 'active' : ''}`}
                  onClick={() => setCurrentView(v)}
                >
                  {viewLabels[v]}
                </button>
              ))}
            </div>
          )}

          <div style={{ flex: 1 }} />

          <button
            id="btn-toggle-hide-values"
            onClick={toggleHidden}
            className="btn btn-ghost btn-icon btn-olho"
            title={hidden ? 'Mostrar valores' : 'Ocultar valores'}
            aria-label="Ocultar valores"
            aria-pressed={hidden}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2.1 12.3a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.8 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.8 0" />
              <circle cx="12" cy="12" r="3" />
              <path className="olho-risco" pathLength={1} d="M4 4l16 16" />
            </svg>
          </button>

          <button
            onClick={toggleTheme}
            className="btn btn-ghost btn-icon"
            title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>

        <ConexaoBanner {...conexao} />

        <div className={`app-content ${conexao.estado === 'fora' ? 'is-offline' : ''}`} aria-hidden={conexao.estado === 'fora'}>
          {children}
        </div>
      </main>

      <nav className="barra-app" aria-label="Atalhos">
        {(noDia ? meuDia : atalhos).map(a => (
          <Link key={a.href} href={a.href} className={pathname === a.href ? 'is-atual' : ''} aria-current={pathname === a.href ? 'page' : undefined}>
            <a.icon size={20} />
            {a.label}
          </Link>
        ))}
        <button onClick={() => setSidebarOpen(true)}><Menu size={20} />Menu</button>
      </nav>
    </div>
  )
}
