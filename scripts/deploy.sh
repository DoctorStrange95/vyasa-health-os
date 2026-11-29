#!/bin/bash
# Cloudflare Pages post-build hook.
# Pages automatically deploys the dist/ folder after `npm run build` completes.
# This script intentionally does nothing — just exits cleanly.
echo "✅ Build complete. Cloudflare Pages will deploy dist/ automatically."
exit 0
