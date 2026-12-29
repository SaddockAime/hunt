# Privacy

What a copy of hunt keeps, who else receives any of it, and how to remove it. The short version is on the copy itself, at `/privacy`. For how the data is protected, see [SECURITY.md](SECURITY.md).

Whoever runs a copy holds its data. The makers of hunt receive nothing: there is no tracking, no advertising and no usage report.

## What hunt keeps

| What | Kept until |
|---|---|
| Your account: email, password as a one-way hash, two-step sign-in (the key encrypted, recovery codes as hashes), when you were last here | The account is deleted |
| Your profile, with the contact details, photo and references you put in it, facts about you and your saved answers for forms | You change or delete it |
| Your applications: the posting, resume, letter and email with earlier versions, chat, notes, interviews, offers, and what happened when. Once sent, a copy of your profile as it was then, without your photo | You delete the application |
| Jobs: the postings found for you, your searches and scores. Untouched postings move to the Archive (after 30 days unless you change it). A dismissed one keeps its title, company, place and link, without its text | You remove them. Nothing is removed on its own |
| The daily search: your saved searches, what it found, and its recent runs | You delete them. Dismissing a find removes its text |
| Companies you hid | You unhide them |
| What was found when an employer was checked | Replaced by the next check; no longer shown after 30 days |
| Your settings and your AI key (encrypted, readable only for your account) | You change them |
| What each AI task read and wrote | 24 hours, or what you choose (1 hour to 30 days) in Settings → Your data |
| Zips of your PDFs | Downloaded, or an hour |
| Failed sign-ins: the internet address, email or browser, and a count | A successful sign-in, or a day |
| Password reset links (as hashes) and invite codes | Used or expired; the admin can remove invite codes |

The admin sees each account's email, when it was last here and how many applications it tracks. Whoever runs the server can read what is stored on it. Don't put ID, passport or bank numbers in hunt.

The server's log holds errors without the data involved. On a copy without email, it also holds password reset links, with the account's email.

## What leaves the server

| Who | When | What |
|---|---|---|
| The AI provider whose key you added | Each AI task you ask for, or your daily search runs | [Below](#what-the-ai-provider-receives) |
| Job sources switched on by the admin (ReliefWeb, Himalayas, We Work Remotely, MyJobMag Kenya, FreeHire, Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor, BambooHR, JSearch, Adzuna) | Searches in Jobs and the daily search | Words, place, country and filters, and the copy's key for that source. Nothing from your profile. Feeds and company boards are read whole and matched on the server |
| A posting's website | You fetch a link, or open a draft in **Start applying** (to see if it's still open) | A request for the page, with nothing about you |
| An employer's website, and `rdap.org` | **Check this employer**, and after a daily search for its best finds | Requests for public pages, and when the web address was registered. Nothing about you |
| The copy's email service, if set up | Password links, new jobs and follow-up reminders | Your email address and the message. Turn notices off in Settings → Emails from hunt |
| Sites you open yourself: local job boards (some through a Google search), DuckDuckGo under **Look them up yourself** | You click the link | Your own browser's visit |

hunt sends no application. You send each one from your own mail app or on the employer's site.

### What the AI provider receives

| Task | What's sent |
|---|---|
| Reading and scoring a posting | The posting, and your profile without your name, contact details, references or links |
| Writing or rewriting a resume, letter or email, the application chat, follow-ups, form answers, interview preparation | Your name, headline, city and work history (no email, phone, address or references), the job, the facts you gave for it, your writing sample if you added one, and your saved answers only for messages and questions |
| Importing a resume | The whole file, contact details and references included |
| A reply you paste, when you press **Read it for me** | The pasted text, the role and company |
| Checking an employer | The company's name, the posting without email addresses, and text from the employer's website |
| The daily note on Home | Nothing about you |

What you write in the chat, or a posting's contact person, can hold other people's details. How long the provider keeps the data, whether it trains on it and where it processes it are set by its terms and your account with it.

## Cookies

Only hunt's own: to stay signed in (24 hours, or 30 days if you ask), to recognise a browser that signed in before (a year), and to remember your time zone and how you like the screen.

## Removing your data

- **Delete an application:** it goes with its documents, chat, notes and history.
- **Settings → Your data → Delete everything:** removes what you entered. Your account stays, empty.
- **Delete my account** (same place): removes the account and everything in it. The admin can also delete an account.

This can't reach database backups the operator keeps, files you exported, or what an AI provider already received. **Export** gives you your data as one file (not your password, sign-in records or task data).

## Reading websites

Requests from `hunt/<version>` come from a person using a copy of hunt. When it reads an employer's website or checks whether a posting is still open, hunt reads your robots.txt first and follows it, under the token `hunt` (and `dossier`, the project it's built on). It reads a few public pages, one at a time, and stops when your site answers 403 or 429. Job feeds and company boards follow robots.txt too. To keep hunt out:

```
User-agent: hunt
Disallow: /
```

## If you run a copy for other people

You're responsible for their data. Check your country's data protection law: it may require you to register, to tell people what this page says, and to limit sending personal data abroad, including to AI providers. This isn't legal advice.
