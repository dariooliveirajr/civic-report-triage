#!/usr/bin/env bash
# Exports the local reports and uploads them as the asset of the
# "reports-snapshot" GitHub release, replacing the previous file (ADR 0008).
# Run from the repository folder after `npm run import-reports`.
set -euo pipefail

tag=reports-snapshot
file=data/reports-snapshot.json.gz

npm run --silent export-snapshot

if ! gh release view "$tag" >/dev/null 2>&1; then
  gh release create "$tag" --prerelease --latest=false --title "Reports snapshot" \
    --notes "Köln reports for the deployed app (ADR 0008). Open data: Datenlizenz Deutschland – Zero – Version 2.0. Replaced by each npm run publish-snapshot."
fi
gh release upload "$tag" "$file" --clobber
echo "Published. On the server: Actions › Server jobs › load-reports-snapshot"
