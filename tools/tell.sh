#!/bin/bash
# One issue for each kind of trouble, and none while all is well. Needs GH_TOKEN and REPO.
# tools/tell.sh open <title> <text>    opens it, or adds a line at most once a week while it stays open
# tools/tell.sh close <title> <text>   closes it if it is open
set -euo pipefail
what=$1 title=$2 text=$3
n=$(gh issue list -R "$REPO" --state open --search "\"$title\" in:title" --json number,title -q "map(select(.title == \"$title\"))[0].number // empty")
if [ "$what" = close ]; then
  [ -z "$n" ] || gh issue close "$n" -R "$REPO" -c "$text"
elif [ -z "$n" ]; then
  gh issue create -R "$REPO" -t "$title" -b "$text"
else
  last=$(gh issue view "$n" -R "$REPO" --json comments,createdAt -q '(.comments[-1].createdAt // .createdAt)')
  [ $(($(date +%s) - $(date -d "$last" +%s))) -lt 604800 ] || gh issue comment "$n" -R "$REPO" -b "$text"
fi
