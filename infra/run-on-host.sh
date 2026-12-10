#!/bin/bash
# Runs shell commands on the civic-report-triage instance through SSM and waits
# for the result. Used by the deploy and server-job workflows (GitHub runner side).
# Usage: run-on-host.sh <comment> <command> [<command> ...]
set -euo pipefail

comment="$1"
shift

instance_id="$(aws ec2 describe-instances \
  --filters Name=tag:Name,Values=civic-report-triage Name=instance-state-name,Values=running \
  --query 'Reservations[0].Instances[0].InstanceId' --output text)"
if [ -z "$instance_id" ] || [ "$instance_id" = "None" ]; then
  echo "::error::No running instance tagged Name=civic-report-triage" >&2
  exit 1
fi

parameters="$(jq -n '{commands: $ARGS.positional}' --args "$@")"
command_id="$(aws ssm send-command --instance-ids "$instance_id" \
  --document-name AWS-RunShellScript --comment "$comment" \
  --timeout-seconds 3600 --parameters "$parameters" \
  --query Command.CommandId --output text)"
echo "SSM command $command_id on $instance_id"

# Up to an hour: a month of imports takes a minute or two, a deploy less.
status=Pending
for _ in $(seq 1 360); do
  sleep 10
  status="$(aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance_id" \
    --query Status --output text 2>/dev/null || echo Pending)"
  case "$status" in Pending | InProgress | Delayed) ;; *) break ;; esac
done

aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance_id" \
  --query '[StandardOutputContent, StandardErrorContent]' --output text
echo "Status: $status"
[ "$status" = "Success" ]
