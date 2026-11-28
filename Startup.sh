#!/bin/bash
[ -z "$BASH_VERSION" ] && exec bash "$0" "$@"

LOG_FILE="server.log"
DATE_FORMAT="+%Y-%m-%d %H:%M:%S"
FAST_CRASHES=0
STOP=0
NODE_PID=""

log_message() {
    echo "[$(date "$DATE_FORMAT")] $1" | tee -a "$LOG_FILE"
}

on_stop() {
    STOP=1
    if [ -n "$NODE_PID" ]; then
        kill -TERM "$NODE_PID" 2>/dev/null
    fi
}

trap on_stop INT TERM

log_message "🚀 Iniciando servidor POORPLIX API..."

node scripts/check.js --startup || exit 1

while [ "$STOP" -eq 0 ]
do
    START=$(date +%s)
    log_message "▶️  Executando node Server.js"

    NODE_ENV=${NODE_ENV:-production} node Server.js > >(tee -a "$LOG_FILE") 2>&1 &
    NODE_PID=$!

    while kill -0 "$NODE_PID" 2>/dev/null; do
        wait "$NODE_PID" 2>/dev/null
    done

    ELAPSED=$(( $(date +%s) - START ))
    NODE_PID=""

    if [ "$STOP" -eq 1 ]; then
        break
    fi

    log_message "⚠️  Servidor encerrado após ${ELAPSED}s"

    if [ "$ELAPSED" -lt 5 ]; then
        FAST_CRASHES=$((FAST_CRASHES + 1))
    else
        FAST_CRASHES=0
    fi

    if [ "$FAST_CRASHES" -ge 5 ]; then
        log_message "❌ O servidor caiu 5 vezes seguidas logo ao iniciar. Corrija o erro acima e rode npm start novamente."
        exit 1
    fi

    log_message "🔄 Reiniciando em 2 segundos..."
    sleep 2
done

log_message "🛑 Servidor parado."
exit 0
