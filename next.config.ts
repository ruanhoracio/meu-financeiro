import type { NextConfig } from "next";

// O app nao usa nenhum recurso de servidor do Next (todas as telas sao
// client-side), entao e exportado como site estatico em ./out e servido
// pelo Worker da Cloudflare (ver wrangler.jsonc e worker/index.ts).
const nextConfig: NextConfig = {
  output: "export",
};

export default nextConfig;
