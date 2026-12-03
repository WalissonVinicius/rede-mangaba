import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { profileSchema } from "../lib/profile.ts";
import { directorySeed } from "../scripts/seed-directory.mjs";

test("os contatos têm protocolos permitidos e os campos de controle ficam no servidor", () => {
  const check = url => profileSchema.safeParse({ name: "Conta Teste", links: [{ label: "Contato", url }] }).success;
  for (const url of ["https://example.org/a", "http://example.org", "mailto:teste@example.org"]) assert.ok(check(url));
  for (const url of ["javascript:alert(1)", "data:text/plain,test", "https://a:b@example.org", "mailto:teste@example.org?bcc=outra@example.org", "//example.org", ""]) assert.equal(check(url), false);
  assert.equal(profileSchema.safeParse({ name: "Conta Teste", id: "doc-01", owner: "outro" }).success, false);
});

// PGLITE_MODULE can point at an external PGlite install to exercise PostgreSQL without a hosted project.
test("PostgreSQL protege a associação, a edição, a exclusão e a carga repetida", { skip: !process.env.PGLITE_MODULE }, async () => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
  const db = new PGlite();
  const originals = ["Pessoa D'Exemplo", "Segunda Pessoa"].map((name, i) => (
    { ...profileSchema.parse({ name }), id: "doc-0" + (i + 1) }
  ));
  const claims = Object.fromEntries(["conta1@example.org", "conta2@example.org"].map(address =>
    [createHash("sha256").update(address).digest("hex"), "doc-01"]));
  const seed = directorySeed(originals, claims);
  const migration = await readFile(new URL("../supabase/migrations/202612030001_directory.sql", import.meta.url), "utf8");
  const photos = await readFile(new URL("../supabase/migrations/202612030002_member_photos.sql", import.meta.url), "utf8");
  const uploads = await readFile(new URL("../supabase/migrations/20261203150929_portrait_uploads.sql", import.meta.url), "utf8");
  const uid = n => "00000000-0000-4000-a000-" + String(n).padStart(12, "0");
  async function assume(n) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [n ? uid(n) : ""]);
    await db.exec(n ? "set role authenticated" : "set role anon");
  }
  const directory = async () => (await db.query("select public.mangaba_directory() x")).rows[0].x;
  const profile = profileSchema.parse({ name: "Perfil de teste", role: "Dados" });
  const save = async (value = profile) => (await db.query("select public.mangaba_save_profile($1::jsonb) x", [JSON.stringify(value)])).rows[0].x.member;
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;`);
    await db.exec(migration);
    await db.exec(photos);
    await db.exec("create schema storage; create table storage.buckets (id text, name text, public boolean, file_size_limit bigint, allowed_mime_types text[])");
    await db.exec(uploads);
    await db.exec(seed);
    for (const n of [1, 2, 3, 4]) {
      await db.query("insert into auth.users values($1, $2, $3)", [uid(n), 'conta' + n + '@example.org', n === 4 ? null : new Date().toISOString()]);
    }
    await assume(0);
    const initial = await directory();
    assert.deepEqual(initial.members, originals);
    assert.equal(initial.mine, null);
    assert.equal(initial.signedIn, false);
    assert.deepEqual(Object.keys(initial.members[0]).sort(), [...Object.keys(profile), "id"].sort());
    await assert.rejects(save(), /permission denied/);
    await assert.rejects(db.query("select * from mangaba.claim_emails"), /permission denied/);
    await assume(1);
    assert.equal((await directory()).mine, "doc-01");
    assert.equal((await save()).id, "doc-01");
    const portrait = "https://example.org/retrato.webp";
    assert.equal((await save({ ...profile, photo: portrait })).photo, portrait);
    assert.equal((await save()).photo, portrait);
    assert.equal((await directory()).members[0].photo, portrait);
    await assert.rejects(save({ ...profile, photo: "http://example.org/foto" }), /HTTPS/);
    assert.equal((await save({ ...profile, photo: null })).photo, undefined);
    await assert.rejects(save({ ...profile, id: "doc-02" }), /Confira/);
    await assert.rejects(save({ ...profile, links: [{ label: "Inseguro", url: "javascript:alert(1)" }] }), /Confira/);
    await assume(2);
    assert.equal((await directory()).mine, null);
    await assert.rejects(save(), /outra conta/);
    await assert.rejects(db.query("select public.mangaba_delete_profile()"), /outra conta/);
    await assume(1);
    await db.query("select public.mangaba_delete_profile()");
    await db.exec("reset role");
    await db.exec(seed);
    await assume(1);
    assert.equal((await directory()).mine, null);
    assert.equal((await directory()).members.length, originals.length - 1);
    assert.equal((await save()).id, "doc-01");
    await assume(3);
    const fresh = await save();
    assert.notEqual(fresh.id, "doc-01");
    assert.equal((await save({ ...profile, name: "Perfil atualizado" })).id, fresh.id);
    assert.equal((await directory()).members.length, originals.length + 1);
    const folder = createHash("sha256").update("retratos-membros/" + uid(3)).digest("hex");
    const path = folder + "/" + "a".repeat(64) + ".webp";
    const localPhoto = "https://mangaba.walisson.dev/api/retratos/" + path;
    const published = async () => (await db.query("select public.mangaba_portrait_published($1) visible", [path])).rows[0].visible;
    assert.equal(await published(), false);
    await save({ ...profile, photo: localPhoto });
    await assume(0);
    assert.equal(await published(), true);
    await assume(1);
    await save({ ...profile, photo: localPhoto });
    await assume(3);
    await save({ ...profile, photo: portrait });
    assert.equal(await published(), false);
    await save({ ...profile, photo: localPhoto });
    await db.query("select public.mangaba_delete_profile()");
    assert.equal(await published(), false);
    await assume(4);
    assert.equal((await directory()).signedIn, false);
    await assert.rejects(save(), /Confirme seu e-mail/);
  } finally {
    await db.close();
  }
});
