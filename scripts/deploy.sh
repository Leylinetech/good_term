#!/usr/bin/env bash
# Puts the app online at Fly.io. Safe to run again: it only creates what is missing.
set -euo pipefail
stop() { echo "::error::$1"; exit 1; }
app=$(sed -n 's/^app = "\(.*\)"$/\1/p' fly.toml) region=$(sed -n 's/^primary_region = "\(.*\)"$/\1/p' fly.toml) url=$(sed -n 's/^ *APP_URL = "\(.*\)"$/\1/p' fly.toml)

[ -n "${FLY_API_TOKEN:-}" ] || stop "Add a repository secret named FLY_API_TOKEN. The README explains how."
[[ "${SIGNUP_CODE:-}" =~ ^[A-Za-z0-9-]{8,64}$ ]] || stop "Add a repository secret named SIGNUP_CODE: 8 to 64 letters, numbers or dashes."

# Each list is read on its own line, so a failed lookup stops here instead of looking like "nothing exists yet".
apps=$(flyctl apps list --quiet)
if ! grep -qE "^[[:space:]]*$app[[:space:]]*$" <<<"$apps"; then
  orgs=$(flyctl orgs list --json)
  [ "$(jq length <<<"$orgs")" = 1 ] || stop "The Fly.io token should belong to exactly one organization."
  flyctl apps create "$app" --org "$(jq -r 'keys[0]' <<<"$orgs")" || stop "Could not create $app. If the name is taken, change it in fly.toml (two places)."
fi
volumes=$(flyctl volumes list --app "$app" --json)
if [ "$(jq 'map(select(.name == "data")) | length' <<<"${volumes:-[]}")" = 0 ]; then
  flyctl volumes create data --app "$app" --region "$region" --size 1 --yes
fi
printf 'SIGNUP_CODE=%s\n' "$SIGNUP_CODE" | flyctl secrets import --app "$app" --stage
# One server only: the database is a single file.
flyctl deploy --app "$app" --remote-only --ha=false --yes

for _ in $(seq "${TRIES:-30}"); do
  if [ "$(curl -s -m 10 "$url/healthz" || true)" = ok ]; then echo "::notice title=Good Terms is online::$url"; exit 0; fi
  sleep "${WAIT:-5}"
done
stop "It was published, but $url is not answering yet. Check the app's logs in the Fly.io dashboard."
