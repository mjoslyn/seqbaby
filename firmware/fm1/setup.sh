#!/bin/sh
# Fetch fm1-base (the platform this firmware is built on) at the commit it was
# written against, into ./platform. Not a git submodule on purpose: the site's
# deploys clone this repository and have no use for it.
set -e
cd "$(dirname "$0")"
REPO=https://github.com/charlesvestal/fm1-base
REV=30ec73719322a81822e74907e08712e9a22a92f3
if [ ! -d platform/.git ]; then
    git clone "$REPO" platform
fi
git -C platform fetch --quiet origin
git -C platform checkout --quiet "$REV"
git -C platform submodule update --init --recursive
echo "platform: fm1-base $(git -C platform rev-parse --short HEAD)"
