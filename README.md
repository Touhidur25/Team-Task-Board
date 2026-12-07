# Team Task Board

A real-time Kanban board (mini Trello) built with **React** and **Supabase**. Teams can create boards, invite members with roles, drag tasks between columns, attach files, and comment, with every change syncing live across users.

**Live demo:** https://YOUR-APP.vercel.app
**Demo accounts:** `demo1@example.com` / `YOUR_PASSWORD` · `demo2@example.com` / `YOUR_PASSWORD`

![Board screenshot](./screenshots/board.png)

## Features

- **Auth**: email/password signup and login, protected routes, profile with avatar
- **Boards and roles**: owner / editor / viewer, invite members by email, change roles, remove or leave
- **Kanban**: columns, tasks, drag and drop (within and across columns) with persistent ordering
- **Realtime**: task, column, comment and role changes sync instantly; live presence shows who is online
- **Storage**: private task attachments (signed URLs) and public avatars
- **Comments**: live per-task comment threads

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React (Vite), React Router, dnd-kit |
| Backend | Supabase: Postgres, Auth, Row Level Security, Storage, Realtime |
| Hosting | Vercel (frontend), Supabase (backend) |

## How the four Supabase features fit together

**Auth**: Supabase Auth issues the session; a database trigger creates a `profiles` row for every new user.

**Row Level Security**: all authorization lives in the database, not in the UI. Helper functions (`is_board_member`, `can_edit_board`, `is_board_owner`) are used by policies on every table. Hiding a button for viewers is cosmetic; the database rejects the write regardless.

**Storage**: attachments live in a private bucket under `board_id/task_id/filename`. Storage policies read the first path segment and reuse the same membership functions, so only members of a board can read or write its files.

**Realtime**: the client subscribes to `postgres_changes` filtered by `board_id`. Realtime respects RLS, so users only receive events for rows they are allowed to read. Presence tracks who has a board open.

## Data model

```
profiles ──< board_members >── boards ──< columns ──< tasks ──< comments
                                   └────────────────────< attachments
```

Full schema, policies and triggers: [`supabase/schema.sql`](./supabase/schema.sql)

## Design decisions and challenges

- **Task ordering**: each task has a `double precision` position. Dropping a card between two others sets its position to their average, so one drag updates one row instead of renumbering the whole column.
- **Denormalized `board_id`** on tasks, comments and attachments keeps RLS policies to a single indexed check and lets Realtime filter by board.
- **Optimistic UI**: drags update the screen first and roll back from the server if the write fails.
- **RLS gotchas**: an insert followed by `select()` can fail if the select policy cannot yet see a membership created by a trigger, so the boards select policy also accepts the owner directly. Denied updates and deletes return zero rows instead of an error, so the client checks row counts.
- **Realtime DELETE events** cannot be filtered by column, so handlers match by primary key only.

## Run locally

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in the SQL Editor
2. Clone this repo and install:
   ```bash
   npm install
   ```
3. Create `.env.local`:
   ```
   VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
4. Start the dev server:
   ```bash
   npm run dev
   ```

For local testing, turn off **Confirm email** under Authentication → Providers → Email.

## Possible next steps

- Email invites for people who have not signed up yet
- Task labels, due dates and notifications
- Private Realtime channels for presence
- Cleanup of orphaned storage files when tasks are deleted
- Automated RLS tests