#!/bin/zsh
# Sobe o servidor de desenvolvimento.
#   .claude/dev.sh            -> porta 3000, banco real
#   .claude/dev.sh sem-banco  -> porta 3001, banco inalcancavel (testa o aviso de queda)
#
# Volume exFAT: o macOS cria AppleDouble (._*) na cache do Turbopack, que
# parseia os nomes como numeros e morre. Descartamos a cache a cada start.
export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH"
export COPYFILE_DISABLE=1
cd "/Volumes/SSD Ruan/IA/Antigravity/meu-financeiro"
PORT=3000
if [ "$1" = "sem-banco" ]; then
  export NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:9"
  PORT=3001
fi
rm -rf .next/dev/cache/turbopack
find .next -name '._*' -delete 2>/dev/null
exec node node_modules/.bin/next dev -p $PORT
