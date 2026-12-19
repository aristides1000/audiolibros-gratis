#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

RETRY_DELAY="${RETRY_DELAY:-60}"
DEFAULT_LETTERS=(A B C D E F G H I J K L M N O P Q R S T U V W X Y Z)
LIMIT="${LIMIT:-20}"
BATCH_SIZE="${BATCH_SIZE:-10}"
INPUT_FILE=""
LETTERS=()

MASTER_FILE="src/data/book_aliases_es.json"

STOP_REQUESTED=0
CHILD_PID=""

cleanup() {
  STOP_REQUESTED=1
  echo ""
  echo "Señal de parada recibida (Ctrl+C). Saliendo de forma segura sin dañar $MASTER_FILE..."
  if [[ -n "$CHILD_PID" ]] && kill -0 "$CHILD_PID" 2>/dev/null; then
    kill -TERM "$CHILD_PID" 2>/dev/null || true
    wait "$CHILD_PID" 2>/dev/null || true
  fi
  exit 130
}

trap cleanup INT TERM

print_usage() {
  cat <<EOF
Uso:
  ./scripts/run_aliases.sh [LETRA ...] [--limit N] [--batch-size N] [--input RUTA]

Ejemplos:
  ./scripts/run_aliases.sh A
  ./scripts/run_aliases.sh A --limit 50 --batch-size 10
  ./scripts/run_aliases.sh                # Recorre de la A a la Z

Variables configurables:
  RETRY_DELAY  Segundos de espera antes de reintentar tras un fallo (por defecto: 60).
  LIMIT        Máximo de títulos nuevos por ronda (por defecto: 20).
  BATCH_SIZE   Cantidad de títulos por petición a Gemini (por defecto: 10).
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --limit)
      [[ $# -lt 2 ]] && { echo "Error: --limit requiere un número." >&2; exit 1; }
      LIMIT="$2"
      shift 2
      ;;
    --limit=*)
      LIMIT="${1#--limit=}"
      shift
      ;;
    --batch-size)
      [[ $# -lt 2 ]] && { echo "Error: --batch-size requiere un número." >&2; exit 1; }
      BATCH_SIZE="$2"
      shift 2
      ;;
    --batch-size=*)
      BATCH_SIZE="${1#--batch-size=}"
      shift
      ;;
    --input)
      [[ $# -lt 2 ]] && { echo "Error: --input requiere una ruta." >&2; exit 1; }
      INPUT_FILE="$2"
      shift 2
      ;;
    --input=*)
      INPUT_FILE="${1#--input=}"
      shift
      ;;
    --help|-h)
      print_usage
      exit 0
      ;;
    --*)
      echo "Error: opción no reconocida: $1" >&2
      print_usage
      exit 1
      ;;
    *)
      LETTER_UPPER="$(printf '%s' "$1" | tr '[:lower:]' '[:upper:]')"
      if [[ ! "$LETTER_UPPER" =~ ^[A-Z0-9]$ ]]; then
        echo "Error: letra inválida '$1'. Usa una sola letra (A-Z)." >&2
        exit 1
      fi
      LETTERS+=("$LETTER_UPPER")
      shift
      ;;
  esac
done

if [[ ! "$LIMIT" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: --limit debe ser un entero positivo (recibido: $LIMIT)." >&2
  exit 1
fi

if [[ ! "$BATCH_SIZE" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: --batch-size debe ser un entero positivo (recibido: $BATCH_SIZE)." >&2
  exit 1
fi

if [[ ! "$RETRY_DELAY" =~ ^[0-9]+$ ]]; then
  echo "Error: RETRY_DELAY debe ser un entero no negativo (recibido: $RETRY_DELAY)." >&2
  exit 1
fi

if [[ ${#LETTERS[@]} -eq 0 ]]; then
  LETTERS=("${DEFAULT_LETTERS[@]}")
fi

cd "$PROJECT_ROOT"

if [[ ! -f ".env" ]]; then
  echo "Error: no se encontró el archivo .env en $PROJECT_ROOT." >&2
  exit 1
fi

merge_and_sync_git() {
  echo "==> Ejecutando merge en $MASTER_FILE..."
  node scripts/generate_aliases.mjs --merge
  local merge_rc=$?
  if [[ $merge_rc -ne 0 ]]; then
    echo "Error al fusionar lotes temporales (exit=$merge_rc)." >&2
    return "$merge_rc"
  fi

  echo "==> Ejecutando limpieza de claves excluidas..."
  node scripts/prune_aliases.mjs
  local prune_rc=$?
  if [[ $prune_rc -ne 0 ]]; then
    echo "Error al depurar claves excluidas (exit=$prune_rc)." >&2
    return "$prune_rc"
  fi

  git status --short -- "$MASTER_FILE"

  if [[ -z "$(git status --porcelain -- "$MASTER_FILE")" ]]; then
    echo "==> Sin cambios nuevos en $MASTER_FILE; no se crea commit."
    return 0
  fi

  local total_books
  total_books="$(node -e "const fs=require('fs'); console.log(Object.keys(JSON.parse(fs.readFileSync('$MASTER_FILE','utf8'))).length);")"
  local commit_msg="chore(aliases): actualizar diccionario book_aliases_es.json (${total_books} libros)"

  echo "==> Cambios detectados en $MASTER_FILE. Haciendo add/commit/push..."
  git add -- "$MASTER_FILE" || return $?
  git commit -m "$commit_msg" || return $?
  git push || return $?
}

interruptible_sleep() {
  local seconds="$1"
  [[ "$seconds" -le 0 ]] && return 0
  sleep "$seconds" &
  CHILD_PID=$!
  wait "$CHILD_PID" 2>/dev/null || true
  CHILD_PID=""
}

echo "Iniciando procesamiento de aliases para letra(s): ${LETTERS[*]}"
echo "Parámetros: limit=$LIMIT | batch-size=$BATCH_SIZE | retry-delay=${RETRY_DELAY}s"

for LETTER in "${LETTERS[@]}"; do
  while true; do
    if [[ "$STOP_REQUESTED" -eq 1 ]]; then
      exit 130
    fi

    echo ""
    echo "========================================"
    echo "Letra: $LETTER | $(date '+%Y-%m-%d %H:%M:%S')"
    echo "========================================"

    CMD=(node --env-file=.env scripts/generate_aliases.mjs --letter "$LETTER" --limit "$LIMIT" --batch-size "$BATCH_SIZE")
    if [[ -n "$INPUT_FILE" ]]; then
      CMD+=(--input "$INPUT_FILE")
    fi

    "${CMD[@]}" &
    CHILD_PID=$!
    wait "$CHILD_PID"
    RC=$?
    CHILD_PID=""

    if [[ "$STOP_REQUESTED" -eq 1 || "$RC" -eq 130 ]]; then
      exit 130
    fi

    if [[ "$RC" -eq 0 ]]; then
      echo "==> Ronda completada correctamente para la letra $LETTER."
      if ! merge_and_sync_git; then
        echo "Advertencia: falló merge/git; reintentando en ${RETRY_DELAY}s..."
        interruptible_sleep "$RETRY_DELAY"
        continue
      fi
      break
    fi

    if [[ "$RC" -eq 1 ]]; then
      echo "Error de configuración o argumentos (exit=1). Corrige el problema antes de continuar." >&2
      exit 1
    fi

    echo "==> Fallo temporal/reintentable para la letra $LETTER (exit=$RC). Esperando ${RETRY_DELAY}s antes de reintentar..."
    interruptible_sleep "$RETRY_DELAY"
  done
done

echo ""
echo "Proceso completado para todas las letras solicitadas."
