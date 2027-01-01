#!/bin/sh
# Area-crop experiment: can a new last layer on face-area crops match the hand grades better?
# On the server:  sh /opt/skinfit/scripts/area/run.sh        (all photos)
#                 sh /opt/skinfit/scripts/area/run.sh 5      (quick check with 5)
#                 sh /opt/skinfit/scripts/area/run.sh save   (all photos, and keep the trained layers)
# Photos pass from one container to the next in memory. The live model is not changed.
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../../docker" || exit 1
limit="${1:-1000}"
save=""
[ "$limit" = "save" ] && limit=1000 && save=1
pictures() {
  sudo docker compose exec -T -e AREA_LIMIT="$limit" web node --input-type=module -e "$(cat "$here/export.mjs")" |
    sudo docker compose exec -T acne-detector python -c "$(cat "$here/crop.py")" |
    sudo docker compose exec -T -e AREA_SAVE="$save" ml-inference python -c "$(cat "$here/train.py")"
}
if [ -n "$save" ]; then
  pictures | sudo docker compose exec -T web node --input-type=module -e "$(cat "$here/save.mjs")"
else
  pictures
fi
