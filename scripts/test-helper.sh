#!/usr/bin/env bash
set -uo pipefail

PORT=15354
DNS=1553
TOKEN=devtoken123
AUTH="Authorization: Bearer $TOKEN"
URL="http://127.0.0.1:$PORT"
DIG="dig +short +time=2 +tries=1 @127.0.0.1 -p $DNS"

pass=0; fail=0
check() {
  local name="$1" expected="$2" actual="$3"
  if [[ "$actual" == *"$expected"* ]]; then
    echo "PASS: $name"; pass=$((pass+1))
  else
    echo "FAIL: $name (expected '$expected', got '$actual')"; fail=$((fail+1))
  fi
}

echo "== 1. unauthorized request rejected =="
code=$(curl -s -o /dev/null -w "%{http_code}" "$URL/status")
check "401 without token" "401" "$code"

echo "== 2. status with token =="
res=$(curl -s -H "$AUTH" "$URL/status")
check "blocking false" '"blocking":false' "$res"

echo "== 3. forwarding works (example.org) =="
res=$($DIG example.org A | head -1)
if [[ "$res" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] && [[ "$res" != "0.0.0.0" ]]; then
  echo "PASS: got real IP $res"; pass=$((pass+1))
else
  echo "FAIL: unexpected response: $res"; fail=$((fail+1))
fi

echo "== 4. start session blocking example.org =="
res=$(curl -s -X POST -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"domains":["example.org"]}' "$URL/session/start")
check "rules accepted" '"rules":1' "$res"

sleep 0.5
res=$($DIG example.org A)
check "blocked -> 0.0.0.0" "0.0.0.0" "$res"

res=$($DIG www.example.org A)
check "subdomain blocked too" "0.0.0.0" "$res"

res=$($DIG reddit.com A | head -1)
if [[ "$res" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] && [[ "$res" != "0.0.0.0" ]]; then
  echo "PASS: non-blocklisted domain still resolves ($res)"; pass=$((pass+1))
else
  echo "FAIL: reddit.com unexpectedly: $res"; fail=$((fail+1))
fi

echo "== 5. stop session =="
curl -s -X POST -H "$AUTH" "$URL/session/stop" > /dev/null
sleep 0.5
res=$($DIG example.org A | head -1)
if [[ "$res" != "0.0.0.0" ]]; then
  echo "PASS: unblocked after stop ($res)"; pass=$((pass+1))
else
  echo "FAIL: still blocked after stop"; fail=$((fail+1))
fi

echo "== 6. watchdog lifts block when heartbeats stop =="
curl -s -X POST -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"domains":["example.org"]}' "$URL/session/start" > /dev/null
echo "   waiting 18s for watchdog..."
sleep 18
res=$(curl -s -H "$AUTH" "$URL/status")
check "watchdog disabled blocking" '"blocking":false' "$res"

echo
echo "RESULTS: $pass passed, $fail failed"
exit $fail
