#!/bin/zsh
# Sobe o app local: gera o site estatico e serve pelo Worker, com a API e
# o banco D1 locais (.wrangler/state), em http://localhost:8787.
#
# Volume exFAT: o macOS cria arquivos ._* que quebram o cache do Next e
# nao podem ir para ./out; por isso o .next e descartado antes do build.
export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH"
export COPYFILE_DISABLE=1 WRANGLER_SEND_METRICS=false
cd "/Volumes/SSD Ruan/IA/Antigravity/meu-financeiro"
rm -rf .next out
npm run -s build:cf || exit 1
exec node node_modules/.bin/wrangler dev --port 8787 --ip 127.0.0.1
