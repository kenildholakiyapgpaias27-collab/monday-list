# Proofline

A single-page outbound agent: builds a list of SaaS companies, picks a contact, drafts the first email, handles replies and books calls.

## Run

It is a static page with no build step. Open `index.html`, or serve this folder:

```bash
python3 -m http.server 8000
```

## Deploy (Vercel or Render)

Deploy as a static site with no build command. The output folder is the repository root.

## What works where

| Where it runs | Demo mode (simulated data) | Live mode |
|---|---|---|
| claude.ai artifact | Yes | Yes, using the viewer's connectors |
| Vercel, Render, local | Yes | No |

Live mode needs Claude, Gmail, Google Calendar, Google Sheets, n8n and Hunter connectors, which only claude.ai provides to its own pages. Running live mode elsewhere needs a backend that holds the API keys in environment variables.

No API keys are stored in this repository.

## Saved contacts
Contacts already found in Hunter can be set in the host's `CONTACTS` environment variable, so no email address is stored in this repository.
