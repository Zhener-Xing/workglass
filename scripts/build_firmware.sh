#!/bin/bash
set -euo pipefail

task_root="$(cd "$(dirname "$0")/.." && pwd)"
task_cli="${WORKGLASS_ARDUINO_CLI:-/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli}"
task_sdk="${WORKGLASS_ESP32_SDK:-$HOME/workglass lib builder/lib-builder/out/tools/esp32-arduino-libs/esp32s3}"
task_build="${WORKGLASS_FIRMWARE_BUILD:-/private/tmp/workglass-welded-power-build}"
task_fqbn="esp32:esp32:XIAO_ESP32S3:PSRAM=opi,CDCOnBoot=default"

if [[ $# -ne 0 && ( $# -ne 2 || "$1" != "--upload" ) ]]; then
  echo 'Usage: bash scripts/build_firmware.sh [--upload /dev/cu.usbmodem...]' >&2
  exit 2
fi
if [[ ! -x "$task_cli" ]]; then
  echo 'Arduino CLI not found. Set WORKGLASS_ARDUINO_CLI to its executable path.' >&2
  exit 1
fi
task_config="$task_sdk/qio_opi/include/sdkconfig.h"
if [[ ! -f "$task_config" ]] || ! /usr/bin/grep -q '^#define CONFIG_PM_ENABLE 1' "$task_config"; then
  echo 'Power-enabled ESP32-S3 SDK not found. Set WORKGLASS_ESP32_SDK to the esp32s3 output directory.' >&2
  exit 1
fi
"$task_cli" compile --fqbn "$task_fqbn" \
  --build-property "compiler.sdk.path=$task_sdk" \
  --build-path "$task_build" "$task_root/hardware/sketch_oct12a"

if [[ $# -eq 2 ]]; then
  "$task_cli" upload --fqbn "$task_fqbn" --port "$2" \
    --input-dir "$task_build" "$task_root/hardware/sketch_oct12a"
else
  echo "Firmware compiled: $task_build"
  echo 'Not uploaded. Pass --upload followed by the board port to compile and upload.'
fi
