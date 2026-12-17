#!/usr/bin/env bash
# PreToolUse guard del proyecto. Tres comprobaciones:
#
#   1. Tienda  — bloquea cualquier operación que mencione una tienda Shopify
#                distinta de la guardada en SHOPIFY_STORE_DOMAIN (.env).
#   2. CLI     — bloquea los topics prohibidos del Shopify CLI (app, theme,
#                hydrogen, store create) en llamadas Bash/PowerShell.
#   3. Tema    — el tema no se toca: bloquea las mutations que escriben en él
#                (themeFilesUpsert, themeCreate, themePublish…) y el scope
#                write_themes, tanto inline como dentro de los .graphql que
#                se pasan con --query-file.
#   4. Solo lectura — el proyecto NUNCA escribe en la tienda: bloquea
#                --allow-mutations, los scopes write_* en `shopify store auth`
#                y cualquier `mutation` (inline, en --query-file o al escribir
#                un .graphql). En los .graphql no escribas la palabra
#                "mutation" ni en comentarios: el hook no distingue.
#
# Las comprobaciones 2 y 3 solo se aplican a comandos, salvo que la 3 también
# mira los Write/Edit de ficheros .graphql: escribir *documentacion* que nombre
# `shopify theme` o `themeFilesUpsert` es legitimo, ejecutarlo no.
set -u

payload=$(cat)

deny() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$1"
  exit 0
}

root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

tool=$(printf '%s' "$payload" \
       | grep -oE '"tool_name"[[:space:]]*:[[:space:]]*"[^"]*"' \
       | head -1 | sed 's/.*"\([^"]*\)"$/\1/')

# ---------------------------------------------------------------- 1. tienda --
found=$(printf '%s' "$payload" | grep -oiE '[A-Za-z0-9][A-Za-z0-9-]*\.myshopify\.com' | sort -u)

if [ -n "$found" ]; then
  store=$(grep -m1 '^[[:space:]]*SHOPIFY_STORE_DOMAIN=' "$root/.env" 2>/dev/null \
          | sed 's/^[^=]*=//' | tr -d '"'"'"' \t\r')

  if [ -z "$store" ]; then
    deny "BLOQUEADO: la llamada menciona una tienda Shopify pero no se pudo leer SHOPIFY_STORE_DOMAIN de .env. Para y pide al usuario que defina la tienda."
  fi

  store_lc=$(printf '%s' "$store" | tr 'A-Z' 'a-z')
  bad=""
  for d in $found; do
    d_lc=$(printf '%s' "$d" | tr 'A-Z' 'a-z')
    [ "$d_lc" != "$store_lc" ] && bad="$bad $d_lc"
  done

  if [ -n "$bad" ]; then
    deny "BLOQUEADO por regla del proyecto: tienda Shopify no autorizada ->$bad. La unica tienda permitida es $store_lc (SHOPIFY_STORE_DOMAIN en .env). No reintentes: para y avisa al usuario."
  fi
fi

# ------------------------------------------- 3a. tema: ficheros .graphql --
theme_re='theme(Files(Upsert|Copy|Delete)|Create|Delete|Duplicate|Publish|Update)([^A-Za-z0-9_]|$)'
theme_msg="BLOQUEADO por regla 2.3 de CLAUDE.md: este proyecto no modifica el tema de la tienda (ni ficheros, ni temas, ni su publicacion). Para y pregunta al usuario."

ro_re='(^|[^A-Za-z0-9_])mutation([[:space:]]+[A-Za-z_]|[[:space:]]*[({])'
ro_msg="BLOQUEADO por regla 2.0 de CLAUDE.md: este proyecto es de SOLO LECTURA. Nunca se escribe en la tienda (ni mutations, ni --allow-mutations, ni scopes write_*). Para y avisa al usuario."

case "$tool" in
  Write|Edit)
    if printf '%s' "$payload" | grep -qE '"file_path"[[:space:]]*:[[:space:]]*"[^"]*\.graphql"'; then
      if printf '%s' "$payload" | grep -qE "$theme_re"; then
        deny "$theme_msg (mutation de tema en un .graphql)"
      fi
      if printf '%s' "$payload" | grep -qE "$ro_re"; then
        deny "$ro_msg (mutation en un .graphql)"
      fi
    fi
    exit 0 ;;
  Bash|PowerShell) ;;
  *) exit 0 ;;
esac

# ------------------------------------------------- 2. topics prohibidos CLI --
cli_bad=$(printf '%s' "$payload" \
          | grep -oiE 'shopify[[:space:]]+(app|theme|hydrogen)([[:space:]]|\\n|"|$)|shopify[[:space:]]+store[[:space:]]+(create|delete)' \
          | head -1)

if [ -n "$cli_bad" ]; then
  deny "BLOQUEADO por regla 2.2 de CLAUDE.md: este proyecto solo usa el Shopify CLI para LEER datos via Admin API. Los topics 'app', 'theme', 'hydrogen', 'store create' y 'store delete' estan prohibidos (detectado: $(printf '%s' "$cli_bad" | tr -d '\n')). Para y pregunta al usuario."
fi

# ---------------------------------------------- 3b. tema: comandos store --
if printf '%s' "$payload" | grep -qiE 'shopify[[:space:]]+store[[:space:]]'; then
  if printf '%s' "$payload" | grep -qE 'write_themes'; then
    deny "$theme_msg (scope write_themes)"
  fi
  if printf '%s' "$payload" | grep -qE "$theme_re"; then
    deny "$theme_msg (mutation de tema en el comando)"
  fi
  for f in $(printf '%s' "$payload" | grep -oE '[A-Za-z0-9_./-]+\.graphql' | sort -u); do
    for p in "$root/$f" "$f"; do
      if [ -f "$p" ] && grep -v '^[[:space:]]*#' "$p" | grep -qE "$theme_re"; then
        deny "$theme_msg (mutation de tema en $f)"
      fi
    done
  done
fi

# ------------------------------------------------- 4. solo lectura (2.0) --
# Nada escribe en la tienda: ni --allow-mutations, ni scopes write_*, ni
# mutations inline o dentro de los .graphql que se pasan al CLI.
if printf '%s' "$payload" | grep -qiE 'shopify'; then
  if printf '%s' "$payload" | grep -qE 'allow-mutations|SHOPIFY_FLAG_ALLOW_MUTATIONS'; then
    deny "$ro_msg (--allow-mutations)"
  fi
  if printf '%s' "$payload" | grep -qiE 'shopify[[:space:]]+store[[:space:]]+auth' \
     && printf '%s' "$payload" | grep -qE 'write_[a-z_]+'; then
    deny "$ro_msg (scope write_* en shopify store auth)"
  fi
fi

if printf '%s' "$payload" | grep -qiE 'shopify[[:space:]]+store[[:space:]]+(execute|bulk)'; then
  if printf '%s' "$payload" | grep -qE "$ro_re"; then
    deny "$ro_msg (mutation inline)"
  fi
  for f in $(printf '%s' "$payload" | grep -oE '[A-Za-z0-9_./-]+\.graphql' | sort -u); do
    for p in "$root/$f" "$f"; do
      if [ -f "$p" ] && grep -v '^[[:space:]]*#' "$p" | grep -qE "$ro_re"; then
        deny "$ro_msg (mutation en $f)"
      fi
    done
  done
fi

exit 0
