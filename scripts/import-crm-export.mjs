import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function readLocalEnv(fileContents) {
  const parsed = {};
  for (const line of fileContents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith('#')) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    parsed[match[1]] = value;
  }
  return parsed;
}

function asRecordMap(value, label) {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object indexed by record ID.`);
  }
  return value;
}

async function main() {
  const fileArg = process.argv[2];
  if (!fileArg) {
    throw new Error('Usage: node scripts/import-crm-export.mjs <export.json> [--apply]');
  }
  const exportPath = path.resolve(fileArg);
  const parsedEnv = readLocalEnv(await readFile(path.resolve('.env'), 'utf8').catch(() => ''));
  const env = { ...parsedEnv, ...process.env };
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY;
  const input = JSON.parse(await readFile(exportPath, 'utf8'));

  const students = asRecordMap(input.students, 'students');
  const leads = asRecordMap(input.leads, 'leads');
  const countryGuide = asRecordMap(input.country_guide, 'country_guide');
  const legacyUsers = Array.isArray(input.legacy_users) ? input.legacy_users : [];
  const settings = input.settings_documents !== undefined
    ? asRecordMap(input.settings_documents, 'settings_documents')
    : input.settings && typeof input.settings === 'object' && !Array.isArray(input.settings)
      ? { general: input.settings }
      : {};
  const counts = {
    students: Object.keys(students).length,
    leads: Object.keys(leads).length,
    countryGuide: Object.keys(countryGuide).length,
    settings: Object.keys(settings).length,
  };
  console.log(`Export records: ${counts.students} students, ${counts.leads} leads, ${counts.countryGuide} country-guide documents, ${counts.settings} settings documents.`);
  console.log(`Legacy user profiles available for account recreation: ${legacyUsers.length}; passwords are not included.`);

  if (!process.argv.includes('--apply')) {
    console.log('Dry run only. Add --apply after reviewing the counts to import.');
    return;
  }
  if (!url || !key || !env.SUPABASE_IMPORT_EMAIL || !env.SUPABASE_IMPORT_PASSWORD) {
    throw new Error('Set Supabase URL, anon/publishable key, and partner import email/password in the environment.');
  }

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authError } = await supabase.auth.signInWithPassword({
    email: env.SUPABASE_IMPORT_EMAIL,
    password: env.SUPABASE_IMPORT_PASSWORD,
  });
  if (authError) throw new Error(`Supabase sign-in failed: ${authError.message}`);
  if (!auth.user) throw new Error('Supabase did not return an authenticated import user.');

  const { data: profile, error: profileError } = await supabase
    .from('crm_profiles')
    .select('role, active')
    .eq('id', auth.user.id)
    .single();
  if (profileError) throw new Error(`Could not verify the import user's profile: ${profileError.message}`);
  if (profile.role !== 'partner' || !profile.active) {
    throw new Error('The import account must be an active CRM partner.');
  }

  const records = [];
  for (const [collection, values] of [
    ['students', students],
    ['leads', leads],
    ['country_guide', countryGuide],
  ]) {
    for (const [id, value] of Object.entries(values)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`Invalid ${collection} record for ID ${id}.`);
      }
      records.push({ collection, id: String(value.id || id), payload: { ...value, id: String(value.id || id) } });
    }
  }
  for (const [id, value] of Object.entries(settings)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`Invalid settings record for ID ${id}.`);
    }
    const recordId = String(value.id || id);
    records.push({ collection: 'settings', id: recordId, payload: { ...value, id: recordId } });
  }

  for (let offset = 0; offset < records.length; offset += 200) {
    const batch = records.slice(offset, offset + 200).map((record) => ({
      ...record,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase
      .from('crm_records')
      .upsert(batch, { onConflict: 'collection,id' });
    if (error) throw new Error(`Import stopped at records ${offset + 1}-${offset + batch.length}: ${error.message}`);
    console.log(`Imported ${Math.min(offset + batch.length, records.length)} / ${records.length} records.`);
  }

  await supabase.auth.signOut();
  console.log('Import completed. Legacy login records were intentionally not imported; create staff accounts through Supabase Auth.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
