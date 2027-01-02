# Hollow

Notebooks, quick notes, tasks and a calendar in one quiet place, on a server you own.
In the browser and as a phone app, always in step.

- **Notebooks** of sections and pages, with a block editor, drawings, files and links between pages
- **Quick notes** and checklists in colour, with labels and pins
- **Locked sections**, encrypted with a password of their own
- **Tasks** in lists with sections, on a board with your own columns, or sorted by what matters, with labels, subtasks,
  repeats and reminders, and in a calendar
- **Keyboard first**: everything has a key, and `?` shows them all
- **Live** on all your devices, and it keeps working while the connection is gone
- **Yours**: everything can be exported, and everything can be erased

## What it is made of

| | |
|---|---|
| `backend/` | Node, Express, Prisma, PostgreSQL, Socket.io, Yjs |
| `frontend/` | Next.js, React, Tailwind, three.js, BlockNote |
| `mobile/` | Expo (SDK 54). Shows the interface from `frontend/`, packed into the app, and adds what only a phone can do |

## Run it on a server

```bash
cp .env.example .env   # fill in the three secrets
docker compose up -d --build
```

Hollow is then at the `HOST_PORT` set in `.env`. [DEPLOYMENT.md](./DEPLOYMENT.md) is the full guide:
an Ubuntu server from scratch, access from outside, backups, updates and the phone app.

## Work on it

You need Node 22 or newer, and Docker for the database.

```bash
docker compose -f docker-compose.dev.yml up -d
```

**Backend**, at http://localhost:4000

```bash
cd backend
cp .env.example .env   # DATABASE_URL=postgresql://hollow:changeme@localhost:5433/hollow
npm install
npx prisma migrate dev
npm run dev
npm test               # uses the same database, with throwaway accounts
```

**Web**, at http://localhost:3000. It passes `/api` and `/socket.io` on to the backend.

```bash
cd frontend
npm install
npm run dev
```

**Phone app**, with Expo Go (SDK 54) on a phone in the same Wi-Fi

```bash
cd mobile
cp .env.example .env   # EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:4000
npm install
npm start
```

The app shows the web interface from `mobile/src/interface.json`. `npm run interface` packs it again after
a change in `frontend/`, and the start and build scripts do so by themselves. That needs
`npm install` in `frontend/` once. Files in `frontend/src/native/` are the parts that differ on a phone,
and `protocol.ts` there is all that the app and the page say to each other.

## Good to know

- Only `.env.example` files belong in git, never `.env`.
- The admin page is at `/admin/login`, once `ADMIN_EMAIL` and `ADMIN_PASSWORD` (8 characters or more) are set.
  There you can also give somebody a new password.
- A lost password of a locked section can't be recovered by anybody.
