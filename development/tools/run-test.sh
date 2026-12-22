#!/usr/bin/env bash
# Run one test command without slowing the PC: development/tools/run-test.sh COMMAND...
# Only one runs at a time across all agents; the next waits. It may use 3 CPUs and 4 GB,
# and everything it started (browsers, Xvfb, servers) ends with it. Prints its peak memory.
set -u
[ $# -gt 0 ] || { sed -n '2,4s/^# //p' "$0"; exit 2; }
[ -z "${ZEN_TEST_INSIDE:-}" ] || exec "$@"
exec flock -o "/tmp/zen-mods-test-$(id -u).lock" systemd-run --user --scope --quiet --collect \
  -p CPUWeight=idle -p CPUQuota=300% -p MemoryMax=4G -p MemorySwapMax=0 --setenv=ZEN_TEST_INSIDE=1 \
  nice -n 10 bash -c '
    group=/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)
    "$@"; status=$?
    echo "run-test: exit $status, peak memory $(($(cat "$group/memory.peak") / 1048576)) MB" >&2
    trap "" TERM
    for pid in $(cat "$group/cgroup.procs"); do [ "$pid" = $$ ] || kill "$pid" 2>/dev/null; done
    exit $status' run-test "$@"
