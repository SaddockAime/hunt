# Use hunt from your phone or another computer

`./hunt.sh` listens only on the computer it runs on. To open hunt elsewhere, pick one of these. All give you HTTPS, which the Copy buttons and installing on a phone need.

Set `DOSSIER_PUBLIC_URL` in `.env.hunt` to the address you'll use and run `./hunt.sh` again. Use a long password and turn on two-step sign-in.

## 1. Tailscale: private, no open ports

[Tailscale](https://tailscale.com) joins your devices into a network only you can reach.

1. Install it on the computer running hunt and on your phone, with the same account.
2. In its admin console, under **DNS**, turn on **MagicDNS** and **HTTPS certificates**.
3. On the computer, run `sudo tailscale serve --bg 3000` (use your `HUNT_PORT`). It prints the address.

`sudo tailscale serve reset` stops sharing.

## 2. Cloudflare Tunnel: from any browser, with your own domain

[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) needs a domain on Cloudflare and no open port.

1. Under **Zero Trust → Networks → Tunnels**, create a tunnel and install `cloudflared` on the computer.
2. Add a public hostname pointing to `http://localhost:3000` (your `HUNT_PORT`).
3. For a copy only you use, add it under **Access → Applications** and allow only yourself.

Don't use "quick tunnels" beyond a test: anyone who finds the address can open it.

## 3. A server with a domain

See [install.md](install.md#a-server-with-a-domain).

## Install hunt on your phone

Once hunt opens over HTTPS:

- **Android (Chrome):** the menu (⋮), then **Add to Home screen** or **Install app**.
- **iPhone and iPad (Safari):** Share, then **Add to Home Screen**.
- **A computer (Chrome or Edge):** the install icon in the address bar.

The installed app keeps none of your data on the phone.
