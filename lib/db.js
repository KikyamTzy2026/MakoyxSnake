import { neon } from '@neondatabase/serverless';

export function sql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Add it in Vercel → Settings → Environment Variables.');
  return neon(url);
}

export async function getRoom(id) {
  const rows = await sql()`SELECT data FROM rooms WHERE id = ${id}`;
  return rows[0]?.data ?? null;
}

export async function saveRoom(id, data) {
  if (data === null) {
    await sql()`DELETE FROM rooms WHERE id = ${id}`;
    return;
  }
  await sql()`
    INSERT INTO rooms (id, data, updated_at)
    VALUES (${id}, ${JSON.stringify(data)}::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
  `;
}

export async function syncPublicIndex(id, room) {
  const open = room && room.status === 'waiting' && !room.settings?.isPrivate &&
    Object.keys(room.players || {}).length < (room.settings?.maxPlayers || 12);
  if (open) {
    await sql()`
      INSERT INTO public_rooms (id, created_at)
      VALUES (${id}, ${room.createdAt})
      ON CONFLICT (id) DO UPDATE SET created_at = EXCLUDED.created_at
    `;
  } else {
    await sql()`DELETE FROM public_rooms WHERE id = ${id}`;
  }
}

export async function listPublicRooms(limit = 25) {
  const rows = await sql()`
    SELECT id, created_at FROM public_rooms
    ORDER BY created_at ASC
    LIMIT ${limit}
  `;
  return rows;
}
