#!/usr/bin/env bash
# Asks for the jobs of this run that never started to be run again.
#
# GitHub often cannot spare a macOS runner and drops the job before it starts: "not acquired by
# Runner of type hosted", fifteen minutes, nothing run. The build is fine and the same commit passes
# on the next go, so the run asks for itself again rather than waiting for someone to press the
# button.
#
# A job that never reached a runner holds no steps at all. One that ran and failed holds the step it
# broke on. That is what tells the two apart here, so a build that really breaks still stops and
# waits to be read.
#
# Wants GH_TOKEN with actions:write, and the run it belongs to in GITHUB_RUN_ID and
# GITHUB_RUN_ATTEMPT. How many attempts are enough is the caller's to decide, in the job's `if`.
set -euo pipefail

repo="${GH_REPO:-${GITHUB_REPOSITORY:?no repository}}"
say() {
  echo "$1"
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "$1" >> "$GITHUB_STEP_SUMMARY"
  return 0
}

dropped=$(
  gh api "repos/$repo/actions/runs/${GITHUB_RUN_ID:?}/attempts/${GITHUB_RUN_ATTEMPT:?}/jobs" \
    --paginate --jq '
      [.jobs[]
       | select(.conclusion == "cancelled" or .conclusion == "failure")
       | select(.steps | length == 0)
       | .name]
      | join(", ")'
)

if [ -z "$dropped" ]; then
  say "Every job that failed had started, so this is a real failure and is left to stand."
  exit 0
fi

say "No runner for $dropped, so attempt $((GITHUB_RUN_ATTEMPT + 1)) starts now."
gh run rerun "$GITHUB_RUN_ID" --failed
