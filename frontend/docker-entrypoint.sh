#!/bin/sh
set -eu

escape_js_string() {
  printf '%s' "$1" | tr -d '\r\n' | sed 's/\\/\\\\/g; s/"/\\"/g; s/</\\u003c/g; s/>/\\u003e/g'
}

API_BASE_URL="$(escape_js_string "${VITE_API_BASE_URL:-}")"
SHOW_DEMO_HINT="$(escape_js_string "${VITE_SHOW_DEMO_HINT:-}")"

cat <<EOF > /usr/share/nginx/html/config.js
window.__APP_CONFIG__ = {
  VITE_API_BASE_URL: "${API_BASE_URL}",
  VITE_SHOW_DEMO_HINT: "${SHOW_DEMO_HINT}"
};
EOF

exec "$@"
