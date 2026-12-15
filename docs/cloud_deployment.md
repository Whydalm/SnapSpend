# Deploy SnapSpend on Azure

This is a deployment guide for one Linux VM. It describes a fresh installation with an empty database. A working local site and a validated configuration do not establish that the site is live.

Caddy accepts HTTP and HTTPS requests and sends HTTPS traffic to Express through a private Docker network. The app connects to PostgreSQL 17 on a second, internal network. Only Caddy publishes ports. The database and TLS certificates use named Docker volumes.

## 1. Prepare the hosting account

1. Check eligibility for [Azure for Students](https://azure.microsoft.com/en-us/free/students/). Review the estimated VM, disk, IP and network charges against your subscription and available credit **before creating resources**. Set a budget alert. A stopped VM can still incur storage and IP charges.
2. In the [Azure portal](https://portal.azure.com/), create a dedicated resource group and an [Ubuntu Server 24.04 LTS VM](https://learn.microsoft.com/en-us/azure/virtual-machines/linux/quick-create-portal). Choose x64, SSH public key authentication and a static public IP. Allow at least 2 GB RAM for a small demo. Use 4 GB if OCR or the image build runs out of memory.
3. Restrict inbound SSH (TCP 22) to your current public IP in the network security group. Allow TCP 80 and 443 for the site. Keep 3000 and 5432 private. Ensure the VM has outbound Internet access for package downloads, certificate issuance and Cloudflare Siteverify.
4. Set a [DNS name label on the public IP](https://learn.microsoft.com/en-us/azure/virtual-machines/create-fqdn). Copy the exact fully qualified name Azure displays. Confirm it resolves to the VM. Use that same hostname for the app and the widget.

## 2. Create the Turnstile widget

In the [Cloudflare dashboard](https://dash.cloudflare.com/), open Turnstile and select **Add widget**. Choose Managed and add the exact Azure hostname without a scheme or path. See [widget setup](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/). Keep the site key and secret available for the private SSH session. Do not paste the secret into chat, a repository or a command line.

The server calls [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) for registration and login. It checks the hostname and the requested action. Missing verification, an invalid token or a verification outage prevents login and registration. The public server refuses the built-in test credentials.

## 3. Package the app on Windows

Run these commands from the SnapSpend root. Substitute your VM details and key path. Verify the SSH host fingerprint against the VM before accepting it.

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm check:browser
pnpm package:cloud
$vm = "azureuser@your-actual-dns-name"
$key = "$HOME\.ssh\snapspend.pem"
scp -i $key data/snapspend-cloud.tar.gz "${vm}:snapspend-cloud.tar.gz"
ssh -i $key $vm
```

The allowlist in [package.js](../deploy/package.js) excludes local passwords, user accounts, receipts, backups, tests and installed dependencies. Docker installs Linux dependencies from the lockfile.

## 4. Start the stack on the VM

Install [Docker Engine and the Compose plugin](https://docs.docker.com/engine/install/ubuntu/) on Ubuntu. Then run the following in the SSH session.

```bash
sudo docker compose version
mkdir -p ~/snapspend
cd ~/snapspend
tar -xzf ~/snapspend-cloud.tar.gz
bash deploy/start.sh
```

On first use, enter the hostname, site key and secret when prompted. The script hides the secret, generates separate random PostgreSQL passwords and writes a private `deploy/.env` on the VM. Keep a secure backup of this file. Changing a password in the file alone does not change roles in an existing database.

[Compose](../deploy/compose.yaml) starts PostgreSQL, runs [init.sql](../deploy/init.sql) for a fresh volume, and waits for the web app to reach the database. [Caddy](https://caddyserver.com/docs/automatic-https) obtains a certificate and redirects HTTP to HTTPS. Certificate issuance can take a few minutes. The final check requests `https://YOUR_HOST/healthz` and expects `{"ready":true}`.

The app trusts one reverse proxy. Keep the app port private and route all public requests through Caddy. The app role can create tables in its own database. The administrator password stays with PostgreSQL.

## 5. Verify before sharing

- Open the public URL from a phone using cellular data. Confirm HTTPS, no test-mode banner, and a real widget in both authentication forms.
- Register a disposable demo account and sign out. Sign back in, create a sample receipt and budget, and verify the balance after reloading.
- Check one sample PDF, the month comparison and CSV download. Confirm another demo account has an empty receipt history.
- Restart the app with `sudo docker compose -f deploy/compose.yaml restart app` and check the receipt is still present.

## Updates, backups and troubleshooting

Run the commands below from `~/snapspend` on the VM.

```bash
sudo docker compose -f deploy/compose.yaml ps
sudo docker compose -f deploy/compose.yaml logs --tail=60 app caddy
umask 077
sudo docker compose -f deploy/compose.yaml exec -T postgres pg_dump -U postgres -Fc snapspend > "$HOME/snapspend-$(date +%Y%m%d-%H%M%S).dump"
```

Store database backups securely off the VM. Avoid sharing logs that contain private details. A database dump contains personal data and sessions. Test recovery on an isolated database. Keep the last working deployment archive for rollback.

For a code update, upload the new archive, extract it in the same folder and run `bash deploy/start.sh` again. The existing credentials and volumes are reused. Restore the previous archive for a code rollback if its schema is still compatible. Never use `down -v` on a database you need.

If verification fails, check the DNS name, key pair and outbound connection. For HTTPS errors, check public DNS, port rules and Caddy logs. For a failed readiness check, inspect the database and app status. Avoid posting the output of `docker compose config` because it can contain secrets. Use `config --quiet` to validate.

When the demonstration is over, review running resources and billing. Back up anything you need before removing Azure resources.
