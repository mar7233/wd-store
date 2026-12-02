#!/bin/bash
# Build the live site and publish it to the gh-pages branch (GitHub Pages).
# The Supabase URL and publishable key are public by design (they ship in the browser bundle);
# the database is protected by Row Level Security, not by hiding these values.
set -euo pipefail
cd "$(dirname "$0")/.."
npx vite build
cd dist
touch .nojekyll
git init -q -b gh-pages
git add -A
git commit -qm "Deploy $(date -u +%Y-%m-%dT%H:%MZ)"
git push -f "${1:-origin-pages}" gh-pages
