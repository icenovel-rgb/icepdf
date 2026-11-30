#!/usr/bin/env bash
#
# 맥 배포본(arm64 dmg)을 서명·공증해서 뽑는다.
#
#   scripts/mac-release.sh
#
# 자격증명은 저장소에 두지 않는다. .env.mac 이 있으면 읽고, 없으면 ICEPDF_ENV_MAC 이
# 가리키는 파일을, 그것도 없으면 이미 환경에 있는 값을 쓴다. IceCmd 의 .env.mac 과 같은 이름을 받는다:
#   APPLE_SIGNING_IDENTITY  "Developer ID Application: …"
#   APPLE_API_KEY           App Store Connect API 키 ID
#   APPLE_API_KEY_PATH      .p8 파일 경로
#   APPLE_API_ISSUER        발급자 ID
#
# electron-builder 는 .app 만 공증한다. 사람이 내려받아 여는 것은 dmg 이므로
# dmg 도 따로 서명하고 공증해 티켓을 붙인다.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$root"

envfile=""
if [[ -f .env.mac ]]; then envfile=.env.mac
elif [[ -n "${ICEPDF_ENV_MAC:-}" && -f "$ICEPDF_ENV_MAC" ]]; then envfile=$ICEPDF_ENV_MAC
fi
# shellcheck disable=SC1090
[[ -n "$envfile" ]] && set -a && source "$envfile" && set +a

for name in APPLE_SIGNING_IDENTITY APPLE_API_KEY APPLE_API_KEY_PATH APPLE_API_ISSUER; do
  if [[ -z "${!name:-}" ]]; then
    echo "$name 가 없다. .env.mac 을 만들거나 환경에 넣어라." >&2
    exit 1
  fi
done
if ! security find-identity -v -p codesigning | grep -qF "$APPLE_SIGNING_IDENTITY"; then
  echo "키체인에 '$APPLE_SIGNING_IDENTITY' 인증서가 없다." >&2
  exit 1
fi

key_id=$APPLE_API_KEY
key_path=$APPLE_API_KEY_PATH
issuer=$APPLE_API_ISSUER
version=$(node -p "require('./package.json').version")
app=release/mac-arm64/ICEPDF.app
dmg=release/ICEPDF-$version-arm64.dmg

echo "서명: $APPLE_SIGNING_IDENTITY / 버전: $version"
# electron-builder(@electron/notarize)는 APPLE_API_KEY 를 .p8 경로로, 키 ID 를 APPLE_API_KEY_ID 로 읽는다.
# CSC_NAME 은 "Developer ID Application: " 접두사를 뗀 이름이어야 한다.
APPLE_API_KEY="$key_path" APPLE_API_KEY_ID="$key_id" APPLE_API_ISSUER="$issuer" \
  CSC_NAME="${APPLE_SIGNING_IDENTITY#Developer ID Application: }" \
  npm run dist:mac

echo
echo "=== dmg 서명·공증 ==="
codesign --force --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$dmg"
xcrun notarytool submit "$dmg" --key "$key_path" --key-id "$key_id" --issuer "$issuer" --wait
xcrun stapler staple "$dmg"

echo
echo "=== 서명 확인 ==="
codesign --verify --deep --strict --verbose=2 "$app"
echo "=== Gatekeeper 판정 (앱) ==="
spctl -a -vvv -t install "$app"
echo "=== staple 확인 ==="
xcrun stapler validate "$app"
xcrun stapler validate "$dmg"
echo "=== Gatekeeper 판정 (dmg) ==="
spctl -a -vvv -t open --context context:primary-signature "$dmg"

echo
echo "완성: $dmg"
