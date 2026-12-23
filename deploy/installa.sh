#!/bin/sh
# Prima installazione sul VPS, da lanciare come root in /srv/riciclone.
set -e
cd "$(dirname "$0")/.."
DOMINIO=$(sed -n 's/^RICICLONE_HOST=//p' .env)

./deploy/aggiorna.sh

cp deploy/riciclone.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now riciclone

cp deploy/nginx.conf /etc/nginx/sites-available/riciclone
ln -sf /etc/nginx/sites-available/riciclone /etc/nginx/sites-enabled/riciclone
nginx -t
systemctl reload nginx
certbot --nginx -d "$DOMINIO"
echo "Fatto: https://$DOMINIO"
