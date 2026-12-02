import { sql, type MigrateUpArgs, type MigrateDownArgs } from '@payloadcms/db-postgres';

export async function up({db}: MigrateUpArgs) {
  await db.execute(sql`
    CREATE TABLE ogastv.live_comments (
      id serial PRIMARY KEY,
      event_id integer NOT NULL REFERENCES ogastv.live_events(id) ON DELETE CASCADE,
      name varchar(40) NOT NULL,
      body varchar(500) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX live_comments_event_page ON ogastv.live_comments(event_id, id DESC);
    CREATE TABLE ogastv.live_reactions (
      event_id integer NOT NULL REFERENCES ogastv.live_events(id) ON DELETE CASCADE,
      viewer uuid NOT NULL,
      kind text NOT NULL CHECK (kind IN ('like', 'love', 'applause')),
      PRIMARY KEY(event_id, viewer)
    );
  `);
}

export async function down({db}: MigrateDownArgs) {
  await db.execute(sql`DROP TABLE ogastv.live_reactions, ogastv.live_comments;`);
}
