# Connect Gmail and Google Calendar

With Google connected, hunt sends applications from your own Gmail address, shows employers' replies next to each application, and offers interview times from your calendar. It always asks before it sends anything.

Google asks each person to use an OAuth client of their own: hunt has no Google app of its own, so your mail only ever goes between your server and Google. Making the client takes about 10 minutes, once, and it's free. **Settings → Google** in hunt shows the same steps, with each page linked and the exact redirect address to copy.

## Before you start

Google accepts the redirect address only when it's `http://localhost…`, or HTTPS on a domain name. An IP address (`http://192.168.1.20:3000`) or a name like `hunt.local` won't do. If you open hunt from another computer, give it an HTTPS address first ([remote-access.md](remote-access.md)) and set `DOSSIER_PUBLIC_URL` to it.

## The steps

1. In [Google Cloud Console](https://console.cloud.google.com/projectcreate), **create a project**, named hunt for example.
2. Turn on the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) in it: **Enable** on each.
3. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview) and press **Get started**. Give the app a name (hunt) and your email, choose **External**, and finish.
4. Under [Audience](https://console.cloud.google.com/auth/audience), press **Publish app**, so it says **In production**. Left in Testing, Google stops hunt's access every 7 days.
5. Under [Clients](https://console.cloud.google.com/auth/clients), press **Create client**, choose **Web application**, and add the address Settings → Google shows under **Authorised redirect URIs**. It ends in `/api/google/callback`.
6. Copy the client's ID and secret into Settings → Google, then press **Connect Google account**.

When you connect, Google says it hasn't verified the app. It's your own app, so choose **Advanced**, then **Go to hunt**. You don't need Google's verification for your own use.

## What hunt asks for

| Permission | What it's for |
|---|---|
| Send email (`gmail.send`) | Sending applications and replies from your address. It can't read your mail. |
| Read email (`gmail.readonly`) | Finding employers' replies. Mail that isn't about your applications is left alone. |
| Calendar free/busy and events (`calendar.freebusy`, `calendar.events`) | Offering times when you're free, and adding interviews to your calendar. |

Google's page lets you untick any of them; hunt then does without that part. **Test connection** in Settings → Google checks each one, without sending anything.

## When it stops working

- **"Google no longer accepts hunt's access":** the app was left in Testing (7 days), or you removed hunt's access in your Google account. Publish the app (step 4), then **Connect again**.
- **`redirect_uri_mismatch`:** the address in Google Cloud isn't exactly the one Settings → Google shows. Copy it again; `http` and `https`, and the port, must match.
- **Disconnect** in Settings → Google removes hunt's access at Google; mail already in hunt stays.
