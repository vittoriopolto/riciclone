# Riciclone

Estrazione dei regali di Natale, pensata per telefono e tablet. Le schede dei partecipanti stile "Indovina chi", un cursore per la forza del ciclone, le facce che girano sempre più piano e poi *sbaaam*.

## Come si gioca

1. Dall'icona in alto a destra aggiungi i partecipanti: nome e foto, scattata al momento o presa dalla galleria.
2. Nella stessa pagina controlla i regali in totale (di partenza 16).
3. Nella homepage: **Nuova estrazione**, tocca chi ha portato il regalo, scegli l'intensità, **Estrai**.

Chi ha portato un regalo non può vincerlo, tranne se è l'ultimo e in gioco resta solo quella persona. Se succede prima, l'app fa scegliere il regalo di un altro.

Nel primo giro chi ha già vinto è sfocato e barrato. Quando hanno vinto tutti si riparte tutti in gioco per i regali che restano. Anche nel secondo giro ognuno vince al massimo una volta; per permettere più vittorie c'è un'opzione nelle regole. "Annulla l'ultima" e "Azzera tutto" servono per le prove prima della serata.

Il vincitore lo sceglie il server. L'estrazione dura dai 6 agli 8 secondi, a caso: l'intensità cambia solo la velocità con cui girano le schede. Su iPhone e iPad i suoni si sentono solo se la modalità silenziosa è disattivata.

## Installazione sul VPS

Serve un VPS Ubuntu o Debian con Python 3.10 o superiore e Caddy come servizio di sistema. Punta `riciclone.phvitto.app` al VPS, poi:

```sh
git clone -b main https://github.com/vittoriopolto/riciclone ~/apps/riciclone
sudo ~/apps/riciclone/deploy/installa.sh
```

Lo script avvia l'app sulla porta 8017, con il tuo utente, e aggiunge il sito in fondo a `/etc/caddy/Caddyfile`, senza toccare gli altri. Prima ne salva una copia in `Caddyfile.prima-di-riciclone`; se Caddy rifiuta la modifica, la annulla. Al certificato https pensa Caddy. Dominio e PIN sono in `.env`.

Si entra con un PIN unico, senza account: sta in `.env` e ogni telefono lo chiede una volta sola, poi lo ricorda per 60 giorni. Senza PIN l'app non parte. Per cambiarlo modifica `.env` e lancia `sudo systemctl restart riciclone`: tutti dovranno inserire quello nuovo.

L'https è necessario: senza, il login con PIN e i moduli non funzionano. Se la porta 8017 è occupata, cambiala in `deploy/riciclone.service` e in `deploy/installa.sh`.

Per aggiornare: `cd ~/apps/riciclone && git pull && sudo ./deploy/aggiorna.sh`. Database, foto e chiave segreta stanno tutti in `data/`.

## Sul proprio computer

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
RICICLONE_DEBUG=1 .venv/bin/python manage.py migrate
RICICLONE_DEBUG=1 .venv/bin/python manage.py runserver 0.0.0.0:8000
.venv/bin/python manage.py test
```
