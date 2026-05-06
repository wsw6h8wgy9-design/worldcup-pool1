# World Cup Pool 2026

Private bracket pool web app. Built with Next.js + Supabase.

## Deploy on Vercel

1. Push this folder to a new GitHub repository.
2. Go to vercel.com → Add New Project → Import the repo.
3. Before clicking Deploy, expand **Environment Variables** and add:

| Key | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://ryakgmtlumskrbyhxzci.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_KEY` | `sb_publishable_j83i6EkRcoGvfsJOpePDmg_YbXxtTa3...` (your full publishable key) |

4. Click Deploy. Wait ~2 minutes. Site is live.

## Local dev (optional)

```bash
npm install
cp .env.local.example .env.local
# fill in the two values in .env.local
npm run dev
```

Open http://localhost:3000

## Admin

Sign in with the admin email/password you created in Supabase. The Admin tab appears automatically.
Use it to mark people paid and enter match results.

## Editing matches

The match list lives in `src/app/page.js` near the top — `SAMPLE_MATCHES`.
Replace with the full World Cup schedule when ready.
