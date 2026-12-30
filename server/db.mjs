import pg from 'pg'
export const db = new pg.Pool({ connectionTimeoutMillis: 5000, max: 8 })
db.on('error', e => console.error('[db]', e.message))
export const q = async (sql, a) => (await db.query(sql, a)).rows
export async function init() {
  for (let i = 0; ; i++) {
    try { await db.query('select 1'); break } catch (e) { if (i > 60) throw e; await new Promise(r => setTimeout(r, 1000)) }
  }
  await db.query(`
    create table if not exists boards(id text primary key, name text not null, doc bytea, edit_key text unique not null, view_key text unique not null,
      pw text, template boolean not null default false, created timestamptz not null default now(), updated timestamptz not null default now());
    create table if not exists snapshots(id bigserial primary key, board text not null references boards on delete cascade, at timestamptz not null default now(), label text, doc bytea not null);
    create index if not exists snapshots_board on snapshots(board, at desc);
    create table if not exists assets(id text primary key, board text, mime text not null, name text, data bytea not null, created timestamptz not null default now());
    create table if not exists settings(key text primary key, value text not null);`)
}
export const getSetting = async k => (await q('select value from settings where key=$1', [k]))[0]?.value
export const setSetting = (k, v) => (v == null ? q('delete from settings where key=$1', [k]) : q('insert into settings values($1,$2) on conflict(key) do update set value=excluded.value', [k, v]))
/** Löscht Dateien, auf die kein Board und kein früherer Stand mehr verweist. */
export async function sweepAssets(board) {
  await q(`delete from assets a where a.board=$1 and not exists(select 1 from boards b where position(convert_to(a.id,'UTF8') in b.doc)>0)
    and not exists(select 1 from snapshots s where position(convert_to(a.id,'UTF8') in s.doc)>0)`, [board])
}
