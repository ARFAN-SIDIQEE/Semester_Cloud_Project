# MenuCloud AWS CloudWatch Alarms, Load Balancing & Auto Scaling

This directory contains production-ready AWS infrastructure templates for **MenuCloud** in **Sydney (`ap-southeast-2`)**, adding automated CPU/memory/disk/ALB alerting, Application Load Balancing, and horizontal EC2 Auto Scaling.

## What Is Included

- **`ec2-cloudformation.yaml`**: Full CloudFormation stack provisioning:
  - Private encrypted **Amazon S3** bucket (`BlockPublicAccess` enabled) and least-privilege **IAM Role** (`CloudWatchAgentServerPolicy`, `AmazonSSMManagedInstanceCore`, scoped S3 policy).
  - **Application Load Balancer (ALB)** with `/api/v1/health/ready` target health checks and optional HTTPS (TLS 1.3) listener + HTTP→HTTPS redirect.
  - Least-privilege **Security Groups**: ALB accepts `80/443`; EC2 nodes accept app port `3000` **only from the ALB** and SSH `22` only from `AllowedSshCidr`.
  - **Launch Template** (IMDSv2 required, encrypted `gp3` volume, detailed EC2 monitoring, CloudWatch Agent auto-installed via `UserData`).
  - **Auto Scaling Group (`menucloud-app-asg`)**: `MinSize=1`, `DesiredCapacity=1`, `MaxSize=4`, ELB health checks, rolling updates, **target-tracking scaling** at `65%` average CPU, and **step scaling** on high memory (`>80%`) / low CPU (`<20%`).
  - **SNS Topic (`menucloud-alerts`)** with email notifications for `ALARM`, `OK`, and ASG launch/terminate events.
  - **7 CloudWatch Alarms**: `HighCpuAlarm`, `LowCpuAlarm`, `HighMemoryAlarm`, `HighDiskAlarm`, `UnhealthyHostsAlarm`, `Alb5xxErrorsAlarm`, and `AlbHighLatencyAlarm`.
  - **CloudWatch Dashboard (`MenuCloud-<region>`)**: CPU, memory, disk, in-service instances, ALB request volume, 5XX errors, unhealthy hosts, and response latency.
- **`cloudwatch-agent-config.json`**: Collects `CPU`, `mem_used_percent`, `swap_used_percent`, and `disk_used_percent` under namespace `MenuCloud/EC2` aggregated by `AutoScalingGroupName` and `InstanceId`, plus Nginx and PM2 log streams.
- **`../scripts/setup-cloudwatch-agent.sh`**: One-command script to enable memory/disk/log telemetry on an existing single EC2 instance.

## Important: Stateless Prerequisites Before Scaling Past 1 Instance

Because your app already uses **MongoDB Atlas** (cloud database) and **Amazon S3** (shared object storage), core menu/restaurant data works seamlessly across multiple EC2 nodes. Before setting `DesiredCapacity > 1` or `MaxSize > 1`, note:

1. **JWT Secret**: All instances in the Auto Scaling Group must share the same `JWT_SECRET` (store it in AWS Systems Manager Parameter Store or Secrets Manager, or bake `.env` retrieval into your golden AMI startup script).
2. **Revoked Tokens**: Logout revocation in `auth.service.ts` is currently in-memory per node (`revokedJtis`). For strict cross-instance revocation, back it with Redis or MongoDB.
3. **Golden AMI**: Create an AMI from your working MenuCloud EC2 instance (with Node.js, PM2, built app, and startup script) and pass its ID via `AmiId` so newly launched nodes boot ready to pass `/api/v1/health/ready`.

## Option A — Enable CloudWatch Agent on Your Existing EC2 Host

1. Attach an IAM role with `CloudWatchAgentServerPolicy` to your running EC2 instance.
2. SSH into the instance and run:

```bash
cd ~/restroq-app
chmod +x infrastructure/scripts/setup-cloudwatch-agent.sh
sudo ./infrastructure/scripts/setup-cloudwatch-agent.sh
```

3. Open **AWS CloudWatch → Metrics → All metrics → MenuCloud/EC2** to verify `mem_used_percent` and `disk_used_percent` arrive within ~2 minutes.

## Option B — Deploy the Full ALB + Auto Scaling + Alarms Stack

```bash
aws cloudformation deploy \
  --region ap-southeast-2 \
  --stack-name menucloud-prod \
  --template-file infrastructure/aws/ec2-cloudformation.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    VpcId=vpc-xxxxxxxx \
    PublicSubnetIds=subnet-pub1,subnet-pub2 \
    AppSubnetIds=subnet-app1,subnet-app2 \
    KeyName=your-ec2-keypair \
    AllowedSshCidr=YOUR_IP/32 \
    S3BucketName=your-unique-menucloud-bucket \
    AlertEmail=you@example.com \
    MinSize=1 DesiredCapacity=1 MaxSize=4 CpuScaleTarget=65
```

Pass `AmiId=ami-xxxxxxxx` to launch your pre-built MenuCloud golden AMI, and `SslCertificateArn=arn:aws:acm:...` to enable HTTPS on port 443 with automatic HTTP→HTTPS redirect.

## Post-Deployment Verification

1. **Confirm SNS Email Subscription**: Open your inbox and click *Confirm subscription* in the AWS SNS email so alarm notifications activate.
2. **Test Alarm Delivery Safely**:

```bash
aws cloudwatch set-alarm-state \
  --region ap-southeast-2 \
  --alarm-name menucloud-high-cpu \
  --state-value ALARM \
  --state-reason "Testing SNS email delivery"
```

3. **Reset Alarm State**: Return to `OK` after verifying the email arrives:

```bash
aws cloudwatch set-alarm-state \
  --region ap-southeast-2 \
  --alarm-name menucloud-high-cpu \
  --state-value OK \
  --state-reason "Test complete"
```

4. **Review Dashboard**: Open the `CloudWatchDashboardUrl` output from the CloudFormation stack.
