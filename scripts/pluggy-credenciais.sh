#!/bin/zsh
# Guarda a credencial da Pluggy de um perfil em .dev.vars (fora do git) e
# confere se funciona. Cada pessoa usa a propria conta do Meu Pluggy.
#
#   zsh scripts/pluggy-credenciais.sh ruan
#   zsh scripts/pluggy-credenciais.sh karol
#
# Os tres valores ficam em meu.pluggy.ai -> Acesso via API.
cd "$(dirname "$0")/.." || exit 1
case "$1" in
  ruan)  PREFIXO="PLUGGY_" ;;
  karol) PREFIXO="PLUGGY_ESPOSA_" ;;
  *) echo "Uso: zsh scripts/pluggy-credenciais.sh ruan|karol"; exit 1 ;;
esac

echo "\nCredenciais da Pluggy de $1 (meu.pluggy.ai -> Acesso via API)"
read "CLIENT_ID?Client ID: "
CLIENT_SECRET=""
while [[ -z "${CLIENT_SECRET// /}" ]]; do
  read -s "CLIENT_SECRET?Client Secret (cole e aperte Enter; o texto não aparece): "; echo ""
  [[ -z "${CLIENT_SECRET// /}" ]] && echo "  Não recebi nada. Cole de novo e só então aperte Enter." || echo "  Recebido (${#CLIENT_SECRET} caracteres)."
done
read "ITEM_ID?itemId do Nubank: "
CLIENT_ID="${CLIENT_ID// /}"; CLIENT_SECRET="${CLIENT_SECRET// /}"; ITEM_ID="${ITEM_ID// /}"
[[ -z "$CLIENT_ID" || -z "$ITEM_ID" ]] && { echo "Faltou o Client ID ou o itemId. Nada foi salvo."; exit 1 }

echo "Conferindo com a Pluggy..."
API_KEY=$(curl -s -m 30 -X POST https://api.pluggy.ai/auth -H "Content-Type: application/json" \
  -d "{\"clientId\":\"$CLIENT_ID\",\"clientSecret\":\"$CLIENT_SECRET\"}" \
  | python3 -c "import sys, json; print(json.load(sys.stdin).get('apiKey', ''))" 2>/dev/null)
[[ -z "$API_KEY" ]] && { echo "A Pluggy recusou o Client ID / Client Secret. Nada foi salvo."; exit 1 }
CONTAS=$(curl -s -m 30 "https://api.pluggy.ai/accounts?itemId=$ITEM_ID" -H "X-API-KEY: $API_KEY" \
  | python3 -c "import sys, json; print(len(json.load(sys.stdin).get('results', [])))" 2>/dev/null)
[[ "${CONTAS:-0}" == "0" ]] && { echo "Credencial ok, mas esse itemId não trouxe nenhuma conta. Nada foi salvo."; exit 1 }

touch .dev.vars
grep -v -E "^${PREFIXO}(CLIENT_ID|CLIENT_SECRET|ITEM_ID)=" .dev.vars > .dev.vars.tmp
{ cat .dev.vars.tmp; echo "${PREFIXO}CLIENT_ID=$CLIENT_ID"; echo "${PREFIXO}CLIENT_SECRET=$CLIENT_SECRET"; echo "${PREFIXO}ITEM_ID=$ITEM_ID"; } > .dev.vars
rm -f .dev.vars.tmp; chmod 600 .dev.vars
echo "Tudo certo: $CONTAS contas encontradas. Salvo só neste computador. Pode avisar o Claude."
