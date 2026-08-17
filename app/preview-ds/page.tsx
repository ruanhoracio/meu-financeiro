'use client'
/* TEMPORÁRIO — página de preview do design system. Remover antes do deploy. */
import AppLayout from '@/components/layout/AppLayout'
import { TrendingUp, TrendingDown, Wallet, PiggyBank } from 'lucide-react'

export default function PreviewDS() {
  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Visão geral de agosto de 2026</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary">Exportar</button>
          <button className="btn btn-primary">Novo lançamento</button>
        </div>
      </div>

      <div className="summary-cards mb-4">
        <div className="summary-card" style={{ '--card-accent': '#0A1F3B' } as React.CSSProperties}>
          <div className="summary-card-label">Total gasto</div>
          <div className="summary-card-value">R$ 7.480,20</div>
          <div className="summary-card-sub">de R$ 12.000,00 de renda</div>
          <div className="summary-card-icon"><Wallet size={18} /></div>
        </div>
        <div className="summary-card" style={{ '--card-accent': '#1F8A5B' } as React.CSSProperties}>
          <div className="summary-card-label">Sobra do mês</div>
          <div className="summary-card-value">R$ 4.519,80</div>
          <div className="summary-card-sub">37,7% da renda</div>
          <div className="summary-card-icon"><TrendingUp size={18} /></div>
        </div>
        <div className="summary-card" style={{ '--card-accent': '#B85C5C' } as React.CSSProperties}>
          <div className="summary-card-label">Aguardando</div>
          <div className="summary-card-value">R$ 1.245,00</div>
          <div className="summary-card-sub">4 contas em aberto</div>
          <div className="summary-card-icon"><TrendingDown size={18} /></div>
        </div>
        <div className="summary-card" style={{ '--card-accent': '#335379' } as React.CSSProperties}>
          <div className="summary-card-label">Cofrinhos</div>
          <div className="summary-card-value">R$ 9.300,00</div>
          <div className="summary-card-sub">3 metas ativas</div>
          <div className="summary-card-icon"><PiggyBank size={18} /></div>
        </div>
      </div>

      <div className="card card-lg mb-4">
        <h2 style={{ fontSize: '1.125rem', fontWeight: 600, letterSpacing: 'var(--ls-tight)', marginBottom: '1rem' }}>
          Contas do mês
        </h2>
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Descrição</th><th>Categoria</th><th>Vencimento</th><th>Status</th><th>Valor</th>
              </tr>
            </thead>
            <tbody>
              <tr className="row-pago">
                <td>Aluguel</td><td>🏠 Moradia</td><td>05/08</td>
                <td><span className="badge badge-pago">Pago</span></td><td>R$ 2.400,00</td>
              </tr>
              <tr className="row-aguardando">
                <td>Cartão Nubank</td><td>💳 Cartão</td><td>10/08</td>
                <td><span className="badge badge-aguardando">Aguardando</span></td><td>R$ 1.245,00</td>
              </tr>
              <tr className="row-proximo">
                <td>Internet</td><td>📶 Serviços</td><td>18/08</td>
                <td><span className="badge badge-proximo">Próximo</span></td><td>R$ 129,90</td>
              </tr>
            </tbody>
            <tfoot className="table-footer">
              <tr><td colSpan={4}>Total</td><td>R$ 3.774,90</td></tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className="form-grid form-grid-2 mb-4">
        <div className="card card-lg">
          <div className="form-group mb-4">
            <label className="form-label">Descrição</label>
            <input className="form-input" placeholder="Ex: Mercado do mês" />
          </div>
          <div className="form-group">
            <label className="form-label">Categoria</label>
            <select className="form-select"><option>Moradia</option><option>Alimentação</option></select>
          </div>
          <div className="flex gap-2 mt-4">
            <button className="btn btn-primary">Salvar</button>
            <button className="btn btn-ghost">Cancelar</button>
            <button className="btn btn-danger">Excluir</button>
          </div>
        </div>

        <div className="card card-lg">
          <div className="summary-card-label">Meta — Viagem</div>
          <div className="summary-card-value mt-2" style={{ marginBottom: '0.75rem' }}>R$ 6.200 / R$ 10.000</div>
          <div className="progress-bar"><div className="progress-fill" style={{ width: '62%' }} /></div>
          <div className="view-switcher mt-4" style={{ width: 'fit-content' }}>
            <button className="view-tab active">Ruan</button>
            <button className="view-tab">Karol</button>
            <button className="view-tab">Conjunto</button>
          </div>
        </div>
      </div>
    </AppLayout>
  )
}
