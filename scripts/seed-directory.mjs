import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

function quote(value) {
  return "'" + value.replaceAll("'", "''") + "'";
}

export function directorySeed(members, claims) {
  const ids = new Set(members.map(record => record.id));
  assert.equal(ids.size, members.length);
  const profiles = members.map(({ id, ...profile }) => {
    assert.match(id, /^doc-\d+$/);
    return `(${quote(id)}, ${quote(JSON.stringify(profile))}::jsonb)`;
  });
  const emails = Object.entries(claims).map(([hash, id]) => {
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.ok(ids.has(id));
    return `(${quote(hash)}, ${quote(id)})`;
  });

  return `begin;
set local standard_conforming_strings = on;
insert into mangaba.members(id, profile) values
${profiles.join(",\n")}
on conflict (id) do nothing;
insert into mangaba.claim_emails(email_hash, member_id) values
${emails.join(",\n")}
on conflict (email_hash) do nothing;
commit;
`;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { default: members } = await import("../data/membros.js");
  const { default: claims } = await import("../data/claim-ids.server.js");
  process.stdout.write(directorySeed(members, claims));
}
