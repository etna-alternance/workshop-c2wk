#!/bin/sh
# bench.sh <http1.1|http2|http3-only> <runs> [parallel]
# Downloads 20 times the same 30 KB answer, `parallel` at a time (20 by default),
# and prints the time of the whole batch for each run: min, median and max.
# The clock is /proc/uptime, the `date` of busybox has no milliseconds.
for i in $(seq "$2"); do
    start=$(cut -d ' ' -f 1 /proc/uptime)
    curl -s --parallel --parallel-max "${3:-20}" --"$1" --cacert /certs/localhost.crt \
        -o /dev/null "https://localhost/users?count=300&n=[1-20]"
    echo "$start $(cut -d ' ' -f 1 /proc/uptime)" | awk '{ printf "%d\n", ($2 - $1) * 1000 }'
done | sort -n | awk '{ t[NR] = $1 } END { print "min", t[1], "ms, median", t[int((NR + 1) / 2)], "ms, max", t[NR], "ms" }'
