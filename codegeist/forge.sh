#!/bin/sh
# Run the Forge CLI using the credentials stored as Windows user environment variables.
#
# Needed because @forge/cli-shared deletes credentials.json whenever its Windows ACL
# hardening step throws (credential-store.js: `catch { fs.rm(...); throw ... }`). Env vars
# short-circuit that path entirely. See codegeist/SUBMISSION.md.
#
# The token is read from HKCU\Environment at call time and never written to disk.

FORGE_EMAIL="$(reg query 'HKCU\Environment' 2>/dev/null | grep -i 'FORGE_EMAIL' | awk '{print $3}')"
FORGE_API_TOKEN="$(reg query 'HKCU\Environment' 2>/dev/null | grep -i 'FORGE_API_TOKEN' | awk '{print $3}')"
export FORGE_EMAIL FORGE_API_TOKEN

if [ -z "$FORGE_API_TOKEN" ]; then
  echo "FORGE_API_TOKEN is not set. Run: setx FORGE_API_TOKEN \"<token>\"" >&2
  exit 1
fi

exec forge "$@"
