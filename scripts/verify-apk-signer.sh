#!/usr/bin/env bash
set -euo pipefail

apk="${1:?Pass the APK path}"
expected="${2:?Pass the pinned signer SHA-256}"
expected="${expected//:/}"
expected="${expected,,}"
if [[ ! "$expected" =~ ^[0-9a-f]{64}$ ]]; then
  printf 'Invalid pinned signer SHA-256.\n' >&2
  exit 1
fi

sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
apksigner="${APKSIGNER:-$sdk/build-tools/34.0.0/apksigner}"
actual="$("$apksigner" verify --print-certs "$apk" |
  sed -n 's/^Signer #[0-9]* certificate SHA-256 digest: //p')"
if [[ "$actual" != "$expected" ]]; then
  printf 'APK signer SHA-256 differs from the pinned signer.\n' >&2
  exit 1
fi
printf 'APK signer verified: %s\n' "$actual"
