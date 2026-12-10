#!/bin/sh
# Deploy the site to Cloudflare Pages (project "sulyap").
# Works from any folder: it always moves to the repo root first,
# so the upload folder is always ./site, never site/site.
set -e
cd "$(dirname "$0")"
npx wrangler pages deploy site --project-name sulyap "$@"
