# Starts the database, the stand-in for sign-in and the real API. Run from the repository root.
export EMB=/tmp/emb; mkdir -p $EMB; cp ios-check/db.mjs ios-check/dump.sql $EMB/
(cd $EMB && npm init -y >/dev/null && npm i embedded-postgres@16.16.0-beta.19 2>&1 | tail -2)
(cd $EMB && exec nohup node db.mjs) > /tmp/db.log 2>&1 < /dev/null &
for i in $(seq 30); do grep -q ready /tmp/db.log && break; sleep 1; done; cat /tmp/db.log
export SUPABASE_URL=http://localhost:5990 DATABASE_URL=postgresql://ff:ff@localhost:5432/ffe2e DIRECT_URL=postgresql://ff:ff@localhost:5432/ffe2e
(cd apps/api && exec nohup pnpm exec tsx ../../ios-check/api.ts) > /tmp/api.log 2>&1 < /dev/null &
T=
for i in $(seq 40); do curl -s -m 5 localhost:4000/health >/dev/null && T=1 && break; sleep 1; done
nohup node ios-check/hub.mjs > /tmp/hub.log 2>&1 < /dev/null &
sleep 3
TOKEN=$(curl -s -m 5 -XPOST localhost:5990/auth/v1/token -d '{"email":"coach@example.com"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).access_token')
curl -si -m 20 localhost:5990/me -H "authorization: Bearer $TOKEN" | tail -3
cat /tmp/api.log /tmp/hub.log
