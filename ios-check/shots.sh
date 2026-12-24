# Prints each screenshot as base64 between markers, because only the log can be read back.
set -u
for f in $(find "$@" -name '*.png' | sort); do
  n=$(basename "$f" .png | tr ' ' '_'); sips -s format jpeg -s formatOptions 60 -Z 1100 "$f" --out /tmp/s.jpg >/dev/null
  echo "@@SHOT $n"; base64 -i /tmp/s.jpg | fold -w 1000; echo; echo "@@END"
done
