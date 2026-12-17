#!/usr/bin/env bash
# Instala/atualiza a API em /opt/pistas-api (Ubuntu 24.04, venv + uvicorn + systemd + nginx).
# Uso (na máquina de destino, como root): bash deploy.sh
set -euo pipefail
APP=/opt/pistas-api
PORT=8797
mkdir -p "$APP/data"
cp -f app.py tiles.json "$APP/"
if [ ! -x "$APP/.venv/bin/python" ]; then python3 -m venv "$APP/.venv"; fi
"$APP/.venv/bin/pip" install -q --upgrade pip >/dev/null
"$APP/.venv/bin/pip" install -q "fastapi>=0.115" "uvicorn[standard]>=0.30" >/dev/null
id -u pistas-api >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin pistas-api
chown -R pistas-api:pistas-api "$APP"
cat > /etc/systemd/system/pistas-api.service <<UNIT
[Unit]
Description=Patrulha de Pistas API (votos, ranking, consenso)
After=network-online.target
Wants=network-online.target

[Service]
User=pistas-api
Group=pistas-api
WorkingDirectory=$APP
Environment=PYTHONDONTWRITEBYTECODE=1
ExecStart=$APP/.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port $PORT --workers 1 --proxy-headers --forwarded-allow-ips=127.0.0.1 --no-access-log
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now pistas-api
systemctl restart pistas-api
sleep 1
curl -sf "http://127.0.0.1:$PORT/healthz" && echo " api local ok"
# nginx: expõe em /pistas-api/ no vhost padrão (porta 80), pra ser alvo de túnel/proxy
if ! grep -q "pistas-api" /etc/nginx/sites-enabled/lucas-assets; then
  python3 - <<'PY'
p='/etc/nginx/sites-enabled/lucas-assets'; s=open(p).read()
block='''    location /pistas-api/ {
        proxy_pass http://127.0.0.1:8797/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }

    location / {'''
s=s.replace('    location / {', block, 1); open(p,'w').write(s)
PY
  nginx -t && systemctl reload nginx
fi
curl -sf "http://127.0.0.1/pistas-api/healthz" && echo " nginx ok"
