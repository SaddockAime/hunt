# Use hunt from your phone or another computer

hunt runs on one computer, yours or a server, and listens only on that computer (`localhost`), so nobody else on the network can open it. To use it from your phone or a laptop elsewhere, you need a way in. Pick one of the three below.

**This is for a hunt started with Docker** (`./hunt.sh` or `compose.lite.yml`). The desktop app with its data "On this computer" can't be reached from a phone: it listens on that computer only and has no password to sign in with. To use hunt on your phone, run it with Docker on a computer that stays on, and point the desktop app at it ("On my server") if you like its window.

Whichever you choose:

- **Use HTTPS.** Browsers allow copying to the clipboard (the Copy buttons in the apply session) and installing hunt as an app only over HTTPS, or on `localhost` itself. All three ways below give you HTTPS.
- **Set `DOSSIER_PUBLIC_URL`** to the address you'll use, such as `https://hunt.example.org`: in `.env.hunt`, then run `./hunt.sh` again; or, with `compose.lite.yml`, in the `.env` file next to it, then `docker compose -f compose.lite.yml up -d`. Links in notifications and Google's sign-in go back to it.
- **Your password still protects hunt.** Choose a long one, and turn on two-step sign-in in Settings → Sign-in: then a stolen password isn't enough.

## 1. Tailscale: private, no open ports (recommended)

[Tailscale](https://tailscale.com) joins your devices into a private network only you can reach. Nothing is opened to the internet. The personal plan is free.

1. Install Tailscale on the computer running hunt and on your phone, and sign in to the same account on both.
2. In the Tailscale admin console, under **DNS**, turn on **MagicDNS** and **HTTPS certificates**.
3. On the computer running hunt, run:

   ```sh
   sudo tailscale serve --bg 3000
   ```

   Use your `HUNT_PORT` if it isn't 3000. Tailscale prints the address, like `https://my-computer.tail1234.ts.net`.
4. Put that address in `DOSSIER_PUBLIC_URL`, run `./hunt.sh`, and open it on your phone.

Your phone reaches hunt only while Tailscale is on there. `sudo tailscale serve reset` stops sharing it.

## 2. Cloudflare Tunnel: from any browser, with your own domain

[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) makes hunt reachable at an address on your domain, without opening a port on your router. It's free, and needs a domain whose DNS is on Cloudflare.

1. In the Cloudflare dashboard, go to **Zero Trust → Networks → Tunnels** and create a tunnel. Follow its steps to install `cloudflared` on the computer running hunt.
2. Add a **public hostname**, such as `hunt.example.org`, pointing to `http://localhost:3000` (or your `HUNT_PORT`).
3. Recommended: in **Zero Trust → Access → Applications**, add that hostname and allow only your own email. Cloudflare then asks for a code before anyone even sees hunt's sign-in page.
4. Put `https://hunt.example.org` in `DOSSIER_PUBLIC_URL` and run `./hunt.sh`.

Avoid "quick tunnels" (`cloudflared tunnel --url …`) for more than a test: their random address is public to anyone who finds it.

## 3. A server with its own HTTPS

If hunt runs on a server with a domain, put a reverse proxy with HTTPS in front of it, such as Caddy, nginx or Traefik, and set `DOSSIER_PUBLIC_URL` to its address. [SECURITY.md](../SECURITY.md) has what to check.

## Install hunt on your phone

Once hunt opens over HTTPS:

- **Android (Chrome):** the menu (⋮), then **Add to Home screen** or **Install app**.
- **iPhone and iPad (Safari):** the Share button, then **Add to Home Screen**.
- **A computer (Chrome or Edge):** the install icon at the right of the address bar.

hunt then opens in its own window, without the browser's bars. On a phone, the four places used most are in the bar at the bottom: Dashboard, To apply, Positions and Applications. **Menu** opens everything else.

The installed app keeps nothing of yours on the phone: no pages, documents or data are saved there. When the phone is offline, or hunt can't be reached, it says so and offers to try again.
