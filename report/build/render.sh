#!/bin/sh
set -e
BUILD="/c/Users/Colin/Desktop/个人项目/一键薅羊毛/report/build"
SKILL="/c/Users/Colin/.minimax/v2/plugin-cache/official/sha256-tree-v1-10b4b95a7c83169a2d0082afbc6aa7f40260cbf283b2f36be64061d21bbca63d/skills/pdf"
export PATH="/c/Users/Colin/.mavis/pdfshim:$PATH"
HDR=$(cat "$BUILD/header.html")
FTR=$(cat "$BUILD/footer.html")
bash "$SKILL/scripts/make.sh" render --in "$BUILD/report.html" --out "$1" --format A4 --wait 15000 --margin "15mm 12mm 14mm 12mm" --header "$HDR" --footer "$FTR"
