#!/usr/bin/env bash
# Runs only on the disposable Linux CI runner, with an isolated local registry.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
name=dockottr-self-test
tag=localhost:5000/dockottr:testing
source_image="$IMAGE:sha-$GITHUB_SHA"
temp="$(mktemp -d)"
cleanup() {
  docker logs "$name" 2>&1 | tail -25 || true
  docker rm -f "$name" dockottr-ci-registry >/dev/null || true
  docker volume rm dockottr-ci-data >/dev/null || true
  rm -rf "$temp"
}
trap cleanup EXIT
docker run --name dockottr-ci-registry -d -p 127.0.0.1:5000:5000 registry:2
curl -fsS --retry 10 --retry-connrefused http://127.0.0.1:5000/v2/
docker tag "$source_image" "$tag"
docker push "$tag"
docker pull "$tag"
before=$(docker run -d --name "$name" --read-only --cap-drop=ALL --security-opt=no-new-privileges:true \
  --group-add="$(stat -c %g /var/run/docker.sock)" -v /var/run/docker.sock:/var/run/docker.sock \
  -v dockottr-ci-data:/data -p 127.0.0.1:18786:8080 "$tag")
api=http://127.0.0.1:18786/api
call_api() {
  curl -fsS --max-time 5 -b "$temp/cookie" -H 'X-DockOttr: 1' -H 'Content-Type: application/json' "$@"
}
curl -fsS --retry 10 --retry-all-errors --retry-delay 1 "$api/session"
call_api -c "$temp/cookie" -d '{"name":"ci-user","password":"random local test account"}' "$api/setup"
wait_for_idle() {
  for i in {1..100}; do
    if call_api "$api/state" > "$temp/state" 2>/dev/null && jq -e '.busy=="" and .offline==false' "$temp/state" >/dev/null; then return; fi
    sleep 1
  done
  return 1
}
wait_for_idle
# The packaged Store helper must work with a read-only root and no host mounts on DockOttr.
# A runner may have no additional drives under /mnt.
call_api --max-time 30 -d '{}' "$api/store/drives" | jq -e 'type == "array"' >/dev/null
test -z "$(docker ps -aq --filter name=dockottr-drives-)"
# Verify that the archived measurements are available from the packaged worker,
# with a read-only root filesystem and the same socket permissions as production.
for i in {1..15}; do
  if call_api "$api/live" | jq -e --arg name "$name" '.rows | any(.name==$name and (.values.ram | type=="number"))' >/dev/null; then break; fi
  sleep 1
done
call_api "$api/series?name=$name&range=60000" | jq -e '.points | any(.values.ram[1] > 0)' >/dev/null
call_api "$api/logs/$before?tail=50" | jq -e '.lines | any(.text | contains("DockOttr bereit."))' >/dev/null
printf 'FROM %s\nLABEL io.dockottr.test="new"\n' "$source_image" | docker build --provenance=false -t "$tag" -
docker push "$tag"
call_api -d "{\"id\":\"$before\"}" "$api/check"
wait_for_idle
row="$(jq -c --arg name "$name" '.containers[] | select(.name==$name)' "$temp/state")"
echo "$row"
jq -e '.status=="available" and .self and .blocked==""' <<<"$row"
call_api -d "$(jq -c '{id,digest}' <<<"$row")" "$api/update"
for i in {1..100}; do
  after="$(docker inspect -f '{{.Id}}' "$name" 2>/dev/null || true)"
  if [[ -n "$after" && "$after" != "$before" ]]; then break; fi
  sleep 1
done
wait_for_idle
test "$before" != "$(docker inspect -f '{{.Id}}' "$name")"
test "$(docker inspect -f '{{.State.Health.Status}}' "$name")" = healthy
test "$(docker inspect -f '{{index .Config.Labels "io.dockottr.test"}}' "$name")" = new
jq -e '.events | any(.message | contains("DockOttr erfolgreich aktualisiert"))' "$temp/state"
for i in {1..10}; do
  if [[ -z "$(docker ps -aq --filter label=io.dockottr.helper=true)" ]]; then exit 0; fi
  sleep 1
done
exit 1
