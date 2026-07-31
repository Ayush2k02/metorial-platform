#!/bin/sh
set -e

# Creates the per-service databases the fleet compose file needs. Mirrors the
# pattern in src/subspace/init-test-db.sh / src/shuttle/service/init-test-db.sh
# but only for the services this compose file actually runs.
dbs="subspace shuttle voyager voyager-search"
for db in $dbs; do
  exists=$(psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -tAc "SELECT 1 FROM pg_database WHERE datname='${db}'")
  if [ "$exists" != "1" ]; then
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
      -c "CREATE DATABASE \"${db}\";"
  fi
done

echo "Fleet database initialization complete"
