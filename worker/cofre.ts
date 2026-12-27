// Cofre de logins. O servidor so guarda e devolve texto cifrado: a senha do
// cofre e a chave nunca chegam aqui (ver lib/cofre.ts).

import { ErroApi, agoraIso } from './esquema'

type Linha = Record<string, unknown>

const LIMITE = 32 * 1024
const cifrado = (v: unknown): v is string => typeof v === 'string' && v.length >= 24 && v.length <= LIMITE && /^[A-Za-z0-9+/]+=*$/.test(v)
const mudou = () => new ErroApi(409, 'COFRE_MUDOU', 'o cofre mudou em outro aparelho, abra de novo')

export async function abrirCofre(db: D1Database) {
  const [chave, itens] = await db.batch<Linha>([
    db.prepare('SELECT salt, verificador FROM cofre_chave WHERE id = 1'),
    db.prepare('SELECT id, nome, categoria, favorito, cifra, atualizado_em FROM cofre_itens ORDER BY nome'),
  ])
  if (!chave.results[0]) throw new ErroApi(404, 'COFRE', 'cofre ainda não criado')
  return { ...chave.results[0], itens: itens.results.map(i => ({ ...i, favorito: i.favorito === 1 })) }
}

/** `salt` diz com qual senha o item foi cifrado: se ela ja foi trocada, recusa. */
export async function salvarCofre(db: D1Database, a: Linha) {
  const nome = String(a.nome ?? '').trim()
  if (!nome) throw new ErroApi(400, 'NOME', 'escreva um nome')
  if (!cifrado(a.cifra)) throw new ErroApi(400, 'CIFRA', 'conteúdo inválido')
  const categoria = String(a.categoria ?? '').trim() || null
  const agora = agoraIso()
  const r = a.id
    ? await db.prepare('UPDATE cofre_itens SET nome = ?, categoria = ?, cifra = ?, atualizado_em = ? WHERE id = ? AND EXISTS (SELECT 1 FROM cofre_chave WHERE salt = ?)')
      .bind(nome, categoria, a.cifra, agora, String(a.id), String(a.salt ?? '')).run()
    : await db.prepare('INSERT INTO cofre_itens (id, nome, categoria, cifra, criado_em, atualizado_em) SELECT ?1, ?2, ?3, ?4, ?5, ?5 WHERE EXISTS (SELECT 1 FROM cofre_chave WHERE salt = ?6)')
      .bind(crypto.randomUUID(), nome, categoria, a.cifra, agora, String(a.salt ?? '')).run()
  if (r.meta.changes !== 1) throw mudou()
  return null
}

export async function favoritarCofre(db: D1Database, a: Linha) {
  await db.prepare('UPDATE cofre_itens SET favorito = ? WHERE id = ?').bind(a.favorito === true ? 1 : 0, String(a.id ?? '')).run()
  return null
}

export async function excluirCofre(db: D1Database, a: Linha) {
  await db.prepare('DELETE FROM cofre_itens WHERE id = ?').bind(String(a.id ?? '')).run()
  return null
}

/**
 * Troca a senha: o navegador recifra tudo e manda de uma vez. Tudo ou nada.
 * Se a chave ou algum item nao for mais o que ele leu, o salt vira NULL, a
 * coluna recusa e a transacao inteira volta atras.
 */
export async function trocarSenhaCofre(db: D1Database, a: Linha) {
  const itens = Array.isArray(a.itens) ? (a.itens as Linha[]) : []
  if (!cifrado(a.salt) || !cifrado(a.verificador) || itens.some(i => !cifrado(i?.cifra))) throw new ErroApi(400, 'CIFRA', 'conteúdo inválido')
  const lista = JSON.stringify(itens.map(i => ({ id: i.id, cifra: i.cifra, em: i.atualizado_em })))
  try {
    await db.batch([
      db.prepare(
        `UPDATE cofre_chave SET verificador = ?2, salt = CASE WHEN salt = ?3
           AND (SELECT COUNT(*) FROM cofre_itens) = json_array_length(?4)
           AND (SELECT COUNT(*) FROM cofre_itens c JOIN json_each(?4) j ON j.value->>'id' = c.id AND j.value->>'em' = c.atualizado_em) = json_array_length(?4)
         THEN ?1 END WHERE id = 1`,
      ).bind(a.salt, a.verificador, String(a.salt_atual ?? ''), lista),
      db.prepare("UPDATE cofre_itens SET cifra = (SELECT value->>'cifra' FROM json_each(?1) WHERE value->>'id' = cofre_itens.id)").bind(lista),
    ])
  } catch (e) {
    if (/NOT NULL/i.test(String(e))) throw mudou()
    throw e
  }
  return null
}
