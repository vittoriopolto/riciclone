# Riciclone

Estrazione dei regali di Natale, pensata per telefono e tablet. Le schede dei partecipanti stile "Indovina chi", un cursore per la forza del ciclone, le facce che girano sempre più piano e poi *sbaaam*.

## Come si gioca

1. Dall'icona in alto a destra aggiungi i partecipanti: nome e foto, scattata al momento o presa dalla galleria.
2. Nella stessa pagina controlla i regali in totale (di partenza 16).
3. Nella homepage: **Nuova estrazione**, scegli l'intensità, **Estrai**.

Nel primo giro chi ha già vinto è sfocato e barrato. Quando hanno vinto tutti si riparte tutti in gioco per i regali che restano. Anche nel secondo giro ognuno vince al massimo una volta; per permettere più vittorie c'è un'opzione nelle regole. "Annulla l'ultima" e "Azzera tutto" servono per le prove prima della serata.

Il vincitore lo sorteggia il server, con la stessa probabilità per tutti quelli in gioco. L'intensità cambia solo la durata e la velocità dell'animazione. Su iPhone e iPad i suoni si sentono solo se la modalità silenziosa è disattivata.

## Installazione sul VPS

Serve Python 3.10 o superiore, con nginx e systemd. Punta prima il dominio al VPS, poi, come root:

```sh
git clone https://github.com/vittoriopolto/riciclone /srv/riciclone
cd /srv/riciclone
cp .env.example .env          # imposta RICICLONE_HOST e RICICLONE_PIN
./deploy/aggiorna.sh

cp deploy/riciclone.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now riciclone

cp deploy/nginx.conf /etc/nginx/sites-available/riciclone    # cambia server_name
ln -s /etc/nginx/sites-available/riciclone /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d IL-TUO-DOMINIO
```

Si entra con un PIN unico, senza account: lo scegli tu in `.env` (meglio 6 cifre) e ogni telefono lo chiede una volta sola, poi lo ricorda per 60 giorni. Senza PIN l'app non parte. Per cambiarlo modifica `.env` e lancia `systemctl restart riciclone`: tutti dovranno inserire quello nuovo.

L'https è necessario: senza, il login con PIN e i moduli non funzionano. Se la porta 8017 è occupata, cambiala in `riciclone.service` e in `nginx.conf`.

Per aggiornare: `git pull && ./deploy/aggiorna.sh`. Database, foto e chiave segreta stanno tutti in `data/`.

## Sul proprio computer

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
RICICLONE_DEBUG=1 .venv/bin/python manage.py migrate
RICICLONE_DEBUG=1 .venv/bin/python manage.py runserver 0.0.0.0:8000
.venv/bin/python manage.py test
```
