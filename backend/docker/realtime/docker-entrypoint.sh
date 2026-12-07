#!/bin/sh
set -e

# Load the secrets created by the `secrets` service on first start.
. /secrets/env
export DB_PASSWORD="$POSTGRES_PASSWORD"
export API_JWT_SECRET="$JWT_SECRET"
export METRICS_JWT_SECRET="$JWT_SECRET"
export SECRET_KEY_BASE
export DB_ENC_KEY="$REALTIME_DB_ENC_KEY"

# Realtime runs on the Erlang VM and uses a "cookie" as the shared secret that
# cluster nodes present to trust one another. Single node: generate a random one.
if [ -z "${RELEASE_COOKIE:-}" ]; then
  RELEASE_COOKIE="$(openssl rand -hex 28)"
  export RELEASE_COOKIE
fi

# Chain to the image's original entrypoint and command.
exec /usr/bin/tini -s -g -- /app/run.sh "$@"
