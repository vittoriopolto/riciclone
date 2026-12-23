#!/bin/sh
# Dipendenze, database e file statici. Da lanciare come root a ogni aggiornamento.
set -e
cd "$(dirname "$0")/.."
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
.venv/bin/python manage.py migrate --noinput
.venv/bin/python manage.py collectstatic --noinput
chown -R www-data:www-data data
if systemctl is-enabled -q riciclone 2>/dev/null; then systemctl restart riciclone; fi
