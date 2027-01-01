set -u
ROOT=$PWD; W=/tmp/w; mkdir -p $W
export AUTH_TOKEN=$(openssl rand -hex 24) DOMAIN=localhost METRICS_TOKEN=$(openssl rand -hex 16) GRAFANA_PASSWORD=$(openssl rand -hex 16)
export RATE_LIMIT_MAX_REQUESTS=100000
declare -A REV=([old]=b2e619b [new]=8105546)
npm ci --no-audit --no-fund >/dev/null 2>&1
for v in old new; do git worktree add -q $W/$v ${REV[$v]}; done
dc() { v=$1; shift; docker compose -p cb$v -f $W/$v/docker-compose.prod.yml -f $ROOT/.deploycheck/override.yml "$@"; }
for v in old new; do dc $v build -q api worker & done; wait
docker images | grep cb
up() { dc $1 up -d api worker redis 2>&1 | tail -3; for i in $(seq 60); do curl -fs localhost:2399/health >/dev/null && break; sleep 1; done; sleep 15; }
for round in 2; do for v in old new; do
  echo "===== ROUND $round $v"; up $v
  WORKER_C=cb$v-worker-1 API_C=cb$v-api-1 REDIS_C=cb$v-redis-1 BASE=http://127.0.0.1:2399 node $ROOT/.deploycheck/load.mjs $W/$v-$round.json
  if [ $round = 2 ]; then
    echo "--- api.test $v"; (cd $W/$v; ln -sfn $ROOT/node_modules node_modules; API_URL=http://127.0.0.1:2399 node --test --test-reporter=tap tests/api.test.js 2>&1 | grep -E "^# (tests|pass|fail)|^ *not ok|error:")
    echo "--- e2e $v"; (cd $W/$v; CODEBOX_E2E_URL=http://127.0.0.1:2399 CODEBOX_E2E_TOKEN=$AUTH_TOKEN CODEBOX_E2E_WORKER=cb$v-worker-1 CODEBOX_E2E_REDIS=cb$v-redis-1 CODEBOX_E2E_DISRUPT=1 timeout 400 node --test --test-reporter=tap tests/e2e/sandbox.e2e.test.js 2>&1 | grep -E "^# (tests|pass|fail|skipped)|^(not )?ok|error:")
  fi
  echo "--- error log lines $v"; docker logs cb$v-worker-1 2>&1 | grep -iE "error|warning" | cut -c1-200 | sort | uniq -c | head -8
  docker inspect -f '{{.Name}} restarts={{.RestartCount}} oom={{.State.OOMKilled}}' cb$v-worker-1 cb$v-api-1
  dc $v down -v >/dev/null 2>&1
done; done
