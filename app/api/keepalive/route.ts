import { supabase } from '@/lib/supabase'

// Chamado uma vez por dia pelo cron da Vercel (vercel.json). O plano
// gratuito do Supabase pausa projetos sem atividade por cerca de uma
// semana; uma leitura minima por dia mantem o projeto ativo.
// Nao devolve nenhum dado do banco, so se a leitura funcionou.
export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, status } = await supabase.from('categorias').select('id').limit(1)
  const em = new Date().toISOString()
  if (error) {
    return Response.json({ ok: false, status, em }, { status: 503 })
  }
  return Response.json({ ok: true, em })
}
