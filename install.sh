#!/usr/bin/env bash
#
# Cabinet Médical — installation production en une fois.
# Modifiez uniquement le bloc CONFIG, puis lancez :
#   sudo bash install.sh
# Debian ou Ubuntu. Le service redémarre automatiquement après un arrêt.
#
# Laissez CHANGE_ME pour générer un mot de passe. Lettres et chiffres pour
# DB_PASSWORD. ADMIN_PASSWORD accepte les espaces, pas les guillemets ni $.

# --- CONFIG -----------------------------------------------------------------
APP_NAME="cabinet-medical"
DOMAIN="cabinet.example.com"
APP_USER="cabinet"
APP_DIR="/opt/cabinet-medical"
DB_NAME="cabinet"
DB_USER="cabinet"
DB_PASSWORD="CHANGE_ME_DB"
ADMIN_NAME="admin"
ADMIN_PASSWORD="CHANGE_ME_ADMIN"
HTTP_PORT="4180"
SESSION_HOURS="12"
ENABLE_HTTPS="yes"
CERTBOT_EMAIL="admin@example.com"
# --- FIN CONFIG -------------------------------------------------------------

set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

if [[ "${EUID}" -ne 0 ]]; then
  echo "Lancez : sudo bash install.sh"
  exit 1
fi

if [[ ! -f /etc/debian_version ]]; then
  echo "Cet installateur fonctionne sur Debian et Ubuntu."
  exit 1
fi

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${SOURCE_DIR}" == "${APP_DIR}" ]]; then
  echo "Décompressez l'archive dans un autre dossier que ${APP_DIR}."
  exit 1
fi

if [[ ! "${APP_NAME}" =~ ^[a-z][a-z0-9-]{1,40}$ ]]; then
  echo "APP_NAME invalide."
  exit 1
fi

if [[ ! "${APP_USER}" =~ ^[a-z][a-z0-9_-]{1,30}$ ]]; then
  echo "APP_USER invalide."
  exit 1
fi

if [[ ! "${DB_NAME}" =~ ^[a-z][a-z0-9_]{1,30}$ || ! "${DB_USER}" =~ ^[a-z][a-z0-9_]{1,30}$ ]]; then
  echo "DB_NAME et DB_USER : lettre minuscule, puis lettres, chiffres ou _."
  exit 1
fi

if [[ ! "${APP_DIR}" =~ ^/[A-Za-z0-9/_.-]+$ || "${APP_DIR}" == "/" ]]; then
  echo "APP_DIR doit être un chemin absolu."
  exit 1
fi

if [[ ! "${DOMAIN}" =~ ^[A-Za-z0-9.-]+$ ]]; then
  echo "DOMAIN invalide."
  exit 1
fi

if [[ ! "${HTTP_PORT}" =~ ^[0-9]+$ || ! "${SESSION_HOURS}" =~ ^[0-9]+$ ]]; then
  echo "HTTP_PORT et SESSION_HOURS doivent être des nombres."
  exit 1
fi

if [[ "${ENABLE_HTTPS}" != "yes" && "${ENABLE_HTTPS}" != "no" ]]; then
  echo "ENABLE_HTTPS doit être yes ou no."
  exit 1
fi

if [[ -z "${ADMIN_NAME}" || "${#ADMIN_NAME}" -gt 80 ]]; then
  echo "ADMIN_NAME invalide."
  exit 1
fi

placeholder() {
  local value lower
  value="$1"
  lower="$(printf '%s' "${value}" | tr '[:upper:]' '[:lower:]')"
  [[ -z "${value}" || ${#value} -lt 12 || "${lower}" == *change_me* || "${lower}" == "password" || "${lower}" == "admin" ]]
}

reject_admin_password() {
  if printf '%s' "$1" | grep -q '[$"'\''`\\]'; then
    echo "ADMIN_PASSWORD ne doit pas contenir de guillemet, dollar, accent grave ou antislash."
    exit 1
  fi
}

GENERATED_DB=0
GENERATED_ADMIN=0

if placeholder "${DB_PASSWORD}"; then
  DB_PASSWORD="$(openssl rand -hex 24)"
  GENERATED_DB=1
fi

if placeholder "${ADMIN_PASSWORD}"; then
  ADMIN_PASSWORD="$(openssl rand -hex 18)"
  GENERATED_ADMIN=1
fi

if [[ ! "${DB_PASSWORD}" =~ ^[A-Za-z0-9]{12,80}$ ]]; then
  echo "DB_PASSWORD : 12 à 80 lettres ou chiffres, ou laissez CHANGE_ME."
  exit 1
fi

reject_admin_password "${ADMIN_PASSWORD}"

echo "Installation des paquets…"
apt-get update
apt-get install -y ca-certificates curl gnupg rsync nginx postgresql postgresql-contrib ufw openssl

if [[ "${ENABLE_HTTPS}" == "yes" ]]; then
  apt-get install -y certbot python3-certbot-nginx
fi

if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]]; then
  echo "Installation de Node.js 22…"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --create-home --shell /usr/sbin/nologin "${APP_USER}"
fi

install -d -o "${APP_USER}" -g "${APP_USER}" -m 750 "${APP_DIR}"
install -d -o "${APP_USER}" -g "${APP_USER}" -m 750 "/var/backups/${APP_NAME}"

echo "Copie de l'application…"
rsync -a --delete \
  --exclude '.git' \
  --exclude 'node_modules' \
  --exclude 'out' \
  --exclude 'dist' \
  --exclude 'release' \
  --exclude 'data' \
  --exclude '.env' \
  "${SOURCE_DIR}/" "${APP_DIR}/"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

ENV_FILE="${APP_DIR}/.env"
FRESH=1
if [[ -f "${ENV_FILE}" ]]; then
  FRESH=0
  echo "Configuration déjà présente : les mots de passe existants sont conservés."
fi

systemctl enable --now postgresql

if [[ "${FRESH}" == "1" ]]; then
  echo "Création de la base PostgreSQL…"
  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';
  ELSE
    ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASSWORD}';
  END IF;
END
\$\$;
SQL
  if [[ "$(sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'")" != "1" ]]; then
    sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"
  fi
  sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${DB_NAME}" <<SQL
REVOKE ALL ON DATABASE ${DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${DB_NAME} TO ${DB_USER};
GRANT USAGE, CREATE ON SCHEMA public TO ${DB_USER};
ALTER SCHEMA public OWNER TO ${DB_USER};
SQL
  install -d -o "${APP_USER}" -g "${APP_USER}" -m 700 "$(getent passwd "${APP_USER}" | cut -d: -f6)"
  printf '127.0.0.1:5432:%s:%s:%s\n' "${DB_NAME}" "${DB_USER}" "${DB_PASSWORD}" \
    > "$(getent passwd "${APP_USER}" | cut -d: -f6)/.pgpass"
  chown "${APP_USER}:${APP_USER}" "$(getent passwd "${APP_USER}" | cut -d: -f6)/.pgpass"
  chmod 600 "$(getent passwd "${APP_USER}" | cut -d: -f6)/.pgpass"
fi

echo "Installation des dépendances et construction…"
sudo -u "${APP_USER}" env \
  NODE_ENV=development \
  ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
  DATABASE_URL="file:/tmp/cabinet-prisma-generate.db" \
  HOME="$(getent passwd "${APP_USER}" | cut -d: -f6)" \
  npm ci --include=dev --prefix "${APP_DIR}"

if [[ "${FRESH}" == "1" ]]; then
  ADMIN_PASSWORD_HASH="$(
    sudo -u "${APP_USER}" env ADMIN_PASSWORD="${ADMIN_PASSWORD}" HOME="$(getent passwd "${APP_USER}" | cut -d: -f6)" \
      node -e "console.log(require('${APP_DIR}/node_modules/bcryptjs').hashSync(process.env.ADMIN_PASSWORD, 12))"
  )"
  SESSION_SECRET="$(openssl rand -hex 32)"
  umask 077
  cat > "${ENV_FILE}" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=${HTTP_PORT}
DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@127.0.0.1:5432/${DB_NAME}?schema=public
SESSION_SECRET=${SESSION_SECRET}
SESSION_HOURS=${SESSION_HOURS}
ADMIN_NAME=${ADMIN_NAME}
ADMIN_PASSWORD_HASH=${ADMIN_PASSWORD_HASH}
EOF
  chown "${APP_USER}:${APP_USER}" "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  umask 022

  cat > "/root/${APP_NAME}-secrets.txt" <<EOF
Nom : ${ADMIN_NAME}
Mot de passe : ${ADMIN_PASSWORD}
Base : ${DB_NAME}
Utilisateur base : ${DB_USER}
Mot de passe base : ${DB_PASSWORD}
Adresse : ${DOMAIN}
EOF
  chmod 600 "/root/${APP_NAME}-secrets.txt"
fi

pushd "${APP_DIR}" >/dev/null
sudo -u "${APP_USER}" env NODE_ENV=development HOME="$(getent passwd "${APP_USER}" | cut -d: -f6)" \
  npm exec -- prisma generate --schema prisma/schema.postgresql.prisma
sudo -u "${APP_USER}" env NODE_ENV=development HOME="$(getent passwd "${APP_USER}" | cut -d: -f6)" \
  npm exec -- prisma db push --schema prisma/schema.postgresql.prisma
sudo -u "${APP_USER}" env NODE_ENV=development HOME="$(getent passwd "${APP_USER}" | cut -d: -f6)" \
  npm run build:production
popd >/dev/null
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

NODE_BIN="$(command -v node)"
cat > "/etc/systemd/system/${APP_NAME}.service" <<EOF
[Unit]
Description=Cabinet Médical
After=network.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=HOME=${APP_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${NODE_BIN} ${APP_DIR}/out/server/index.js
Restart=always
RestartSec=3
StartLimitIntervalSec=0
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=${APP_DIR}
LimitNOFILE=4096

[Install]
WantedBy=multi-user.target
EOF

cat > "/etc/nginx/sites-available/${APP_NAME}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};
    client_max_body_size 32m;

    location / {
        proxy_pass http://127.0.0.1:${HTTP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sfn "/etc/nginx/sites-available/${APP_NAME}" "/etc/nginx/sites-enabled/${APP_NAME}"
nginx -t
systemctl enable nginx
if systemctl is-active --quiet nginx; then
  systemctl reload nginx
else
  systemctl start nginx
fi

cat > "/etc/cron.d/${APP_NAME}" <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 2 * * * ${APP_USER} pg_dump --host=127.0.0.1 --username=${DB_USER} --dbname=${DB_NAME} --format=custom --file=/var/backups/${APP_NAME}/cabinet-\$(date +\%F).dump && find /var/backups/${APP_NAME} -type f -name 'cabinet-*.dump' -mtime +14 -delete
EOF
chmod 644 "/etc/cron.d/${APP_NAME}"

systemctl daemon-reload
systemctl enable "${APP_NAME}.service"
systemctl restart "${APP_NAME}.service"

if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable
fi

HTTPS_READY=0
if [[ "${ENABLE_HTTPS}" == "yes" && ! "${DOMAIN}" =~ ^[0-9.]+$ && "${DOMAIN}" != *example.com ]]; then
  if certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos -m "${CERTBOT_EMAIL}" --redirect; then
    HTTPS_READY=1
    systemctl reload nginx
  else
    echo "HTTPS non obtenu. Le site répond en HTTP. Relancez l'installateur quand le domaine pointe ici."
  fi
elif [[ "${ENABLE_HTTPS}" == "yes" ]]; then
  echo "HTTPS ignoré : indiquez un vrai nom de domaine, pas une adresse IP ni example.com."
fi

echo
echo "Cabinet Médical est en service."
echo "Journal : journalctl -u ${APP_NAME} -f"
if [[ "${HTTPS_READY}" == "1" ]]; then
  echo "Adresse : https://${DOMAIN}"
else
  echo "Adresse : http://${DOMAIN}"
fi
if [[ "${FRESH}" == "1" ]]; then
  echo "Connexion : ${ADMIN_NAME}"
  if [[ "${GENERATED_ADMIN}" == "1" || "${GENERATED_DB}" == "1" ]]; then
    echo "Mots de passe générés, enregistrés dans /root/${APP_NAME}-secrets.txt"
  fi
  echo "Mot de passe administrateur : ${ADMIN_PASSWORD}"
fi
