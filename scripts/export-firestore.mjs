import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

function isInside(directory, target) {
  const relative = path.relative(directory, target);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function serialize(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]));
  }
  return value;
}

async function exportCollection(db, collectionName) {
  const snapshot = await db.collection(collectionName).get();
  return Object.fromEntries(snapshot.docs.map((document) => {
    const record = serialize(document.data());
    return [document.id, { ...record, id: document.id }];
  }));
}

async function main() {
  const [serviceAccountArg, outputArg] = process.argv.slice(2);
  if (!serviceAccountArg || !outputArg) {
    throw new Error('Usage: node scripts/export-firestore.mjs <service-account.json> <output.json>');
  }

  const projectRoot = path.resolve('.');
  const serviceAccountPath = path.resolve(serviceAccountArg);
  const outputPath = path.resolve(outputArg);
  if (isInside(projectRoot, serviceAccountPath) || isInside(projectRoot, outputPath)) {
    throw new Error('Keep both the service-account key and exported student data outside the project folder.');
  }

  const serviceAccount = JSON.parse(await readFile(serviceAccountPath, 'utf8'));
  if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('The selected file is not a valid Firebase service-account JSON key.');
  }

  const app = initializeApp({
    credential: cert(serviceAccount),
    projectId: serviceAccount.project_id,
  });
  const db = getFirestore(app);

  const [students, leads, countryGuide] = await Promise.all([
    exportCollection(db, 'students'),
    exportCollection(db, 'leads'),
    exportCollection(db, 'country_guide'),
  ]);
  const usersSnapshot = await db.collection('users').get();
  const legacyUsers = usersSnapshot.docs.map((document) => {
    const user = document.data();
    return {
      id: document.id,
      fullName: typeof user.fullName === 'string'
        ? user.fullName
        : typeof user.full_name === 'string' ? user.full_name : '',
      username: typeof user.username === 'string' ? user.username : '',
      role: user.role === 'partner' ? 'partner' : 'staff',
      active: user.active !== false,
    };
  });
  const settingsDocuments = await exportCollection(db, 'settings');
  if (Object.keys(settingsDocuments).length === 0) {
    const legacySnapshot = await db.doc('crm/settings').get();
    if (legacySnapshot.exists) {
      const legacy = legacySnapshot.data();
      settingsDocuments.general = {
        ...(typeof legacy.v === 'string' ? JSON.parse(legacy.v) : serialize(legacy)),
        id: 'general',
      };
    }
  }

  const exportData = { students, leads, country_guide: countryGuide, settings_documents: settingsDocuments, legacy_users: legacyUsers };
  await writeFile(outputPath, JSON.stringify(exportData, null, 2), { encoding: 'utf8', flag: 'wx' });
  console.log(`Exported ${Object.keys(students).length} students and ${Object.keys(leads).length} leads.`);
  console.log(`Exported ${Object.keys(countryGuide).length} country-guide documents.`);
  console.log(`Exported ${Object.keys(settingsDocuments).length} settings documents.`);
  console.log(`Exported ${legacyUsers.length} user profiles without passwords; recreate these accounts with Supabase Auth.`);
  console.log(`Export saved to: ${outputPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
