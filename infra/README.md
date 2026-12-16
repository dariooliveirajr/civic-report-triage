[README](../README.md) › Infrastructure

# Infrastructure: one EC2 host

v0.1 runs on one small EC2 instance with Docker Compose: the same
[`docker-compose.prod.yml`](../docker-compose.prod.yml) stack that CI starts and tests.

| Part | Choice | Why |
|---|---|---|
| Instance | `t3.small` (2 vCPU, 2 GB), Amazon Linux 2023, x86_64 | CI builds x86_64 images; 2 GB fits Postgres, the API and nginx |
| Access | AWS Systems Manager (SSM), no SSH | No port 22, no key pair to lose |
| Network | Security group with inbound 80 and 443 only, Elastic IP | The address stays the same across restarts |
| Postgres data | A separate 10 GB EBS volume, kept when the instance is deleted | Data outlives the instance |
| Secrets | SSM Parameter Store, `SecureString` under `/civic-report-triage/` | Never in the repo, the image or the workflow |
| HTTPS | Caddy container if you have a domain, plain HTTP otherwise | Let's Encrypt with no manual renewal |
| Images | `ghcr.io/dariooliveirajr/civic-report-triage-{api,web}`, pushed by CI from `main` | One build, tested before it ships |

**This project must cost nothing.** The host runs on the AWS **Free plan**, whose starting credits cover it:
at list prices it uses about $25 of credits a month (instance, Elastic IP, 30 GB of gp3 storage).
On the Free plan AWS does not charge you; when the credits or the free period run out it asks you to upgrade,
and without an upgrade the account is closed. Check the current terms when you sign up, and **never upgrade
to the Paid plan** for this project. Tear the host down before then ([Tear down](#tear-down)) if you want to keep the data.
The model APIs are free too: Gemini's free tier and Voyage's free `voyage-4` allowance
([ADR 0007](../docs/decisions/0007-free-model-providers.md)).

Every step below is an AWS CLI command, so the setup can be repeated from scratch.
The commands work in zsh (the macOS default) and bash. Run them **from the repository folder** (step 5 reads
`infra/ec2-user-data.sh`) and in **one terminal session**, because they share shell variables; in a new terminal,
run the block in step 0 again first. After each step, `echo` the variable it set: an empty value means the step failed.
Variables are written as `${name}` where a `:` follows: in zsh, `$account_id:role` would read `:r` as a modifier
and silently drop it.
A parameter that already exists (`ParameterAlreadyExists`) can be skipped.

The first two lines of step 0 let zsh accept pasted comments (bash ignores the line) and move to the repository
folder; change the path if you cloned it elsewhere.

The region is `eu-north-1` (Stockholm). A Free plan account may block other regions with a service control policy
("explicit deny in a service control policy"); pick a region where the commands work and use it everywhere.

## 0. Before you start

- An AWS account on the **Free plan** (choose it at sign-up) with a **zero-spend budget**: Billing and Cost Management ›
  Budgets › Create budget › Use a template › *Zero spend budget*, with your e-mail. It warns you as soon as anything
  would cost money.
- A free Gemini API key ([Google AI Studio](https://aistudio.google.com/apikey)) and a free Voyage AI key
  ([dash.voyageai.com](https://dash.voyageai.com)). Optional: without them the app runs but cannot draft.
- The [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), signed in with an administrator profile (`aws configure sso` or `aws configure`).
- The container images on GHCR must be public, so the host can pull them without a token.
  They are (they follow this public repository); check under Your profile › Packages if a pull is refused.
- The [GitHub CLI](https://cli.github.com/) for step 9.

```bash
setopt interactivecomments 2>/dev/null
cd ~/Downloads/Dario/civic-report-triage
export AWS_REGION=eu-north-1
app=civic-report-triage
account_id=$(aws sts get-caller-identity --query Account --output text)
```

## 1. Secrets in Parameter Store

The database password is generated here and never leaves AWS. The model keys are optional:
without them the app lists reports and the draft button reports that drafting is not configured.

```bash
aws ssm put-parameter --name /$app/POSTGRES_PASSWORD --type SecureString \
  --value "$(openssl rand -hex 24)"

# Type the key when asked; it is not echoed or saved in the shell history.
# printf + read -rs works in both zsh (the macOS default) and bash.
printf 'Gemini API key: '; read -rs key; echo
aws ssm put-parameter --name /$app/LLM_API_KEY --type SecureString --value "$key"; unset key
printf 'Voyage AI API key: '; read -rs key; echo
aws ssm put-parameter --name /$app/EMBEDDING_API_KEY --type SecureString --value "$key"; unset key
```

To change a value later, run the same command with `--overwrite` and deploy again.

## 2. Instance role

The instance may talk to Systems Manager and read its own parameters, nothing else.

```bash
aws iam create-role --role-name $app-instance --assume-role-policy-document '{
  "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Principal": { "Service": "ec2.amazonaws.com" }, "Action": "sts:AssumeRole" }]
}'
aws iam attach-role-policy --role-name $app-instance \
  --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
aws iam put-role-policy --role-name $app-instance --policy-name read-parameters --policy-document "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Effect\": \"Allow\",
    \"Action\": [\"ssm:GetParameter\", \"ssm:GetParameters\", \"ssm:GetParametersByPath\"],
    \"Resource\": \"arn:aws:ssm:${AWS_REGION}:${account_id}:parameter/$app/*\"
  }]
}"
aws iam create-instance-profile --instance-profile-name $app-instance
aws iam add-role-to-instance-profile --instance-profile-name $app-instance --role-name $app-instance
```

## 3. Security group

Inbound HTTP and HTTPS only. There is no SSH rule: shell access goes through SSM (step 7).

```bash
vpc_id=$(aws ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)
security_group_id=$(aws ec2 create-security-group --group-name $app-web \
  --description "HTTP and HTTPS for $app" --vpc-id "$vpc_id" --query GroupId --output text)
for port in 80 443; do
  aws ec2 authorize-security-group-ingress --group-id "$security_group_id" \
    --ip-permissions "IpProtocol=tcp,FromPort=$port,ToPort=$port,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]"
done
```

## 4. Instance image

The latest Amazon Linux 2023 image; the SSM agent comes with it.

```bash
image_id=$(aws ssm get-parameter \
  --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 \
  --query Parameter.Value --output text)
```

## 5. Launch the instance

[`ec2-user-data.sh`](ec2-user-data.sh) runs on first boot. It installs Docker and a pinned, checksum-verified
Compose plugin, then formats and mounts the data volume (`/dev/sdf`) at
`/srv/civic-report-triage/data-volume`. The data volume is **kept** when the instance is deleted.
IMDSv2 is required.

```bash
instance_id=$(aws ec2 run-instances \
  --image-id "$image_id" --instance-type t3.small \
  --iam-instance-profile Name=$app-instance \
  --security-group-ids "$security_group_id" \
  --metadata-options HttpTokens=required,HttpEndpoint=enabled \
  --block-device-mappings '[
    {"DeviceName":"/dev/xvda","Ebs":{"VolumeSize":20,"VolumeType":"gp3","Encrypted":true}},
    {"DeviceName":"/dev/sdf","Ebs":{"VolumeSize":10,"VolumeType":"gp3","Encrypted":true,"DeleteOnTermination":false}}
  ]' \
  --user-data file://infra/ec2-user-data.sh \
  --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$app}]" \
                       "ResourceType=volume,Tags=[{Key=Name,Value=$app}]" \
  --query 'Instances[0].InstanceId' --output text)
aws ec2 wait instance-running --instance-ids "$instance_id"
```

## 6. Elastic IP

```bash
allocation_id=$(aws ec2 allocate-address --domain vpc \
  --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=Name,Value=$app}]" \
  --query AllocationId --output text)
aws ec2 associate-address --instance-id "$instance_id" --allocation-id "$allocation_id"
public_ip=$(aws ec2 describe-addresses --allocation-ids "$allocation_id" --query 'Addresses[0].PublicIp' --output text)
echo "Public address: http://$public_ip"
```

## 7. Check the host

Wait until the instance reports to Systems Manager (one or two minutes), then open a shell on it.
`aws ssm start-session` needs the
[Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html).

```bash
aws ssm describe-instance-information --filters Key=InstanceIds,Values="$instance_id" \
  --query 'InstanceInformationList[0].PingStatus' --output text
aws ssm start-session --target "$instance_id"
```

The first command prints `Online`. The second opens a shell **on the host** (prompt `sh-5.2$`), where your Mac's
variables do not exist. Run this there, then `exit` to return to your Mac:

```bash
sudo cloud-init status --wait && docker compose version && findmnt /srv/civic-report-triage/data-volume
```

It prints `status: done`, the Compose version and the mounted data volume (`xfs`).

## 8. HTTPS (optional, needs a domain)

**Skip this step if you do not own a domain.** v0.1 then serves plain HTTP on the Elastic IP.

Point an `A` record for your domain at the Elastic IP, then store the domain.
The next deploy starts Caddy (Compose profile `https`), which gets a Let's Encrypt certificate.
nginx is then reachable only from the host itself.

```bash
aws ssm put-parameter --name /$app/DOMAIN --type String --value <your domain>
```

Without a `DOMAIN` parameter, v0.1 serves plain HTTP on port 80.

## 9. Deploy role for GitHub Actions

The workflows sign in to AWS with a short-lived GitHub OIDC token: there are no AWS keys in GitHub.
The role may only run commands on the instance tagged `Name=civic-report-triage`,
and only from `main` or a `v*` tag of this repository.

GitHub names the repository in the token's subject claim. This repository uses **immutable subjects**, which
include the owner and repository IDs (`repo:dariooliveirajr@53582656/civic-report-triage@1470209540:…`), so a
deleted and re-created repository with the same name cannot match. The first command reads the exact prefix
from GitHub; check that `echo` prints it before going on.

```bash
oidc_subject=$(gh api repos/dariooliveirajr/civic-report-triage/actions/oidc/customization/sub --jq .sub_claim_prefix)
echo "${oidc_subject}"
aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com
aws iam create-role --role-name $app-deploy --assume-role-policy-document "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Effect\": \"Allow\",
    \"Principal\": { \"Federated\": \"arn:aws:iam::${account_id}:oidc-provider/token.actions.githubusercontent.com\" },
    \"Action\": \"sts:AssumeRoleWithWebIdentity\",
    \"Condition\": {
      \"StringEquals\": { \"token.actions.githubusercontent.com:aud\": \"sts.amazonaws.com\" },
      \"StringLike\": { \"token.actions.githubusercontent.com:sub\": [
        \"${oidc_subject}:ref:refs/heads/main\",
        \"${oidc_subject}:ref:refs/tags/v*\"
      ] }
    }
  }]
}"
aws iam put-role-policy --role-name $app-deploy --policy-name run-on-host --policy-document "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [
    { \"Effect\": \"Allow\", \"Action\": \"ssm:SendCommand\",
      \"Resource\": \"arn:aws:ssm:${AWS_REGION}::document/AWS-RunShellScript\" },
    { \"Effect\": \"Allow\", \"Action\": \"ssm:SendCommand\",
      \"Resource\": \"arn:aws:ec2:${AWS_REGION}:${account_id}:instance/*\",
      \"Condition\": { \"StringEquals\": { \"ssm:resourceTag/Name\": \"$app\" } } },
    { \"Effect\": \"Allow\", \"Action\": [\"ssm:GetCommandInvocation\", \"ec2:DescribeInstances\"],
      \"Resource\": \"*\" }
  ]
}"
```

Then tell the workflows where to go (repository variables, not secrets: none of these is secret):

```bash
gh variable set AWS_REGION --body "$AWS_REGION"
gh variable set AWS_DEPLOY_ROLE_ARN --body "arn:aws:iam::${account_id}:role/$app-deploy"
gh variable set PUBLIC_URL --body "http://$public_ip"
```

With a domain from step 8, set `PUBLIC_URL` to `https://<your domain>` instead.

## Deploying

[`deploy.yml`](../.github/workflows/deploy.yml) runs on every `v*` tag and by hand
(Actions › Deploy › Run workflow, on `main`). It:

1. checks that CI pushed the images for this commit (`sha-<commit>`),
2. signs in to AWS with the role from step 9,
3. runs [`deploy.sh`](deploy.sh) on the host through SSM: fetches this commit's Compose file,
   writes `.env` from Parameter Store, pulls the images and runs `up --wait`
   (the `migrate` service applies new migrations before the API starts),
4. checks `PUBLIC_URL/api/health` and `PUBLIC_URL/`.

The same commands by hand, from a shell on the host (step 7):

```bash
sudo bash -c 'curl -fsSL -o /tmp/deploy.sh https://raw.githubusercontent.com/dariooliveirajr/civic-report-triage/main/infra/deploy.sh && bash /tmp/deploy.sh <full commit sha>'
```

## Data jobs

[`server-jobs.yml`](../.github/workflows/server-jobs.yml) (Actions › Server jobs › Run workflow) runs one job
in a one-off container of the deployed API image:

| Job | What it does | Needs |
|---|---|---|
| `load-reports-snapshot` | Loads the reports published with `npm run publish-snapshot` | A published snapshot |
| `import-last-30-days` | Imports the last 30 whole days of Köln reports (about 2,100, two minutes) | Köln answering the server: it does not today |
| `index-service-pages` | Fetches and embeds the pages in `service-pages/sources.yaml` | `EMBEDDING_API_KEY` |

Köln's report site does not answer this server, so reports come as a snapshot
([ADR 0008](../docs/decisions/0008-reports-snapshot.md)). On your own machine, in the repository folder:

```bash
npm run import-reports -- --from 2026-11-16 --to 2026-12-15
```

```bash
npm run publish-snapshot
```

For the first launch: deploy, publish a snapshot, run `load-reports-snapshot`, then `index-service-pages`.
Drafts work once both model keys are set (step 1) and the pages are indexed.

## Tear down

The data volume and the parameters are kept on purpose. Delete them separately when you are sure.

```bash
aws ec2 terminate-instances --instance-ids "$instance_id"
aws ec2 wait instance-terminated --instance-ids "$instance_id"
aws ec2 release-address --allocation-id "$allocation_id"
aws ec2 delete-security-group --group-id "$security_group_id"
# Only when the data is no longer needed:
# aws ec2 delete-volume --volume-id <the kept data volume, tag Name=civic-report-triage>
# aws ssm delete-parameters --names /$app/POSTGRES_PASSWORD /$app/LLM_API_KEY /$app/EMBEDDING_API_KEY /$app/DOMAIN
```

[README](../README.md)
