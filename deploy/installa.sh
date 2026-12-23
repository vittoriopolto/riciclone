#!/bin/sh
# Prima installazione su un VPS con Caddy. Si può rilanciare senza danni:
#   sudo /srv/riciclone/deploy/installa.sh
set -e
cd "$(dirname "$0")/.."
DOMINIO=$(sed -n 's/^RICICLONE_HOST=//p' .env)
CADDYFILE=${CADDYFILE:-/etc/caddy/Caddyfile}

errore() { echo "ERRORE: $*" >&2; exit 1; }

# Controlli, prima di toccare qualsiasi cosa.
[ "$(id -u)" = 0 ] || errore "lancialo con sudo."
systemctl is-active -q caddy || errore "il servizio caddy non è attivo. Mandami l'output di: sudo ss -ltnp"
systemctl show caddy -p ExecStart | grep -qF -- "$CADDYFILE" ||
    errore "Caddy non usa $CADDYFILE. Mandami l'output di: systemctl show caddy -p ExecStart"
[ -f "$CADDYFILE" ] || errore "non trovo $CADDYFILE."

if ! python3 -c 'import ensurepip, venv' 2>/dev/null; then
    apt-get update -q && apt-get install -y -q python3-venv
fi

./deploy/aggiorna.sh

cp deploy/riciclone.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now riciclone
curl -fsS -o /dev/null --retry 15 --retry-connrefused --retry-delay 1 http://127.0.0.1:8017/entra/ ||
    errore "l'app non risponde. Mandami l'output di: journalctl -u riciclone -n 40"

# Aggiunge il sito in fondo al Caddyfile, senza toccare quelli già presenti.
if grep -qF "$DOMINIO" "$CADDYFILE"; then
    echo "$DOMINIO è già nel Caddyfile: lo lascio com'è."
else
    COPIA="$CADDYFILE.prima-di-riciclone"
    cp -p "$CADDYFILE" "$COPIA"
    printf '\n%s {\n\treverse_proxy 127.0.0.1:8017\n}\n' "$DOMINIO" >> "$CADDYFILE"
    # Se la configurazione non va, Caddy continua con quella vecchia e il file torna com'era.
    if ! caddy adapt --config "$CADDYFILE" --adapter caddyfile > /dev/null || ! systemctl reload caddy; then
        cat "$COPIA" > "$CADDYFILE"
        errore "Caddy ha rifiutato la modifica: ho ripristinato il Caddyfile, gli altri siti non sono cambiati."
    fi
fi

echo "Aspetto il certificato https..."
for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS -o /dev/null --max-time 5 "https://$DOMINIO/entra/" 2>/dev/null; then
        echo "Fatto: https://$DOMINIO"
        exit 0
    fi
    sleep 3
done
echo "L'app è attiva, ma https://$DOMINIO non risponde ancora: controlla che il dominio punti a questo VPS."
