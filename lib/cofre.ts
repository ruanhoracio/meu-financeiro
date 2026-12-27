// Cifra do Cofre. Roda so no navegador: a chave sai da senha do cofre e nunca
// deixa o aparelho; o servidor guarda apenas o texto cifrado. Sem a senha nao
// ha como recuperar. Mesmo formato do meu-assessor (PBKDF2 + AES-256-GCM, com
// os 12 bytes do IV na frente), para abrir o que veio de la.

const ITERACOES = 310_000

export type Segredo = { url?: string; usuario?: string; senha?: string; notas?: string }

const paraB64 = (b: Uint8Array) => btoa(Array.from(b, x => String.fromCharCode(x)).join(''))
const deB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

export const gerarSalt = () => paraB64(crypto.getRandomValues(new Uint8Array(16)))

/** A chave nao e exportavel: nem o proprio app consegue le-la depois. */
export async function derivarChave(senha: string, salt: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: deB64(salt), iterations: ITERACOES, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function cifrar(chave: CryptoKey, dados: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const texto = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(JSON.stringify(dados))))
  const tudo = new Uint8Array(iv.length + texto.length)
  tudo.set(iv)
  tudo.set(texto, iv.length)
  return paraB64(tudo)
}

/** null quando a chave nao e a certa (o proprio GCM percebe). */
export async function decifrar<T>(chave: CryptoKey, cifra: string): Promise<T | null> {
  try {
    const tudo = deB64(cifra)
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: tudo.slice(0, 12) }, chave, tudo.slice(12))
    return JSON.parse(new TextDecoder().decode(claro)) as T
  } catch {
    return null
  }
}

/** Bloco cifrado que serve so para conferir se a senha esta certa. */
export const criarVerificador = (chave: CryptoKey) => cifrar(chave, { ok: true })
export const chaveConfere = async (chave: CryptoKey, verificador: string) => (await decifrar<{ ok?: boolean }>(chave, verificador))?.ok === true

export function gerarSenha(tamanho = 18): string {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?-_+='
  return Array.from(crypto.getRandomValues(new Uint32Array(tamanho)), n => letras[n % letras.length]).join('')
}
