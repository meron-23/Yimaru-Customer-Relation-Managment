# Supabase setup and Firestore cutover

## 1. Create the database tables

In the Supabase Dashboard, open **SQL Editor**, create a query, paste the contents of `migrations/002_crm_records_auth.sql`, and run it. Then run `migrations/003_country_guide_collection.sql` to enable importing country-guide documents.

Do not run `001_initial_schema.sql` for the current app. It is an older normalized draft. If it was already applied, leave it in place; the active CRM uses `crm_records` and `crm_profiles`.

The migrations enable row-level security. CRM records are available only to active authenticated profiles; only partners can write settings, country-guide documents, or manage team roles.

## 2. Create the first partner account

In **Authentication → Users**, create a user with the partner's email and a temporary password. The migration creates a Staff profile automatically. In SQL Editor, promote the first account:

```sql
update public.crm_profiles
set role = 'partner', full_name = 'Partner Name'
where email = lower('partner@example.com');
```

Replace the example name and email with the actual account. Confirm the account in Authentication if email confirmation is enabled. Keep public sign-ups disabled; create additional accounts from the dashboard. New accounts start as Staff and partners can change roles in CRM Settings.

## 3. Add client configuration

Copy the Project URL and anon/publishable key from **Project Settings → API** into the local `.env` file:

```text
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-or-anon-key
```

Restart the Vite dev server after changing `.env`. Never use or expose the `service_role` key in the browser or in a `VITE_` variable. The `.env` file is ignored by Git.

## 4. Export Firestore data

The local exporter uses Firebase Admin SDK. Its reads still count against Firestore quotas. Keep the service-account JSON and exported student data outside the project folder; never commit or share the service-account key.

Run this from the project folder, replacing the first path with the service-account file location:

```powershell
npm run firestore:export -- "C:\Users\user\Downloads\service-account.json" "C:\Users\user\Downloads\firestore-export.json"
```

The export contains every document in the `students`, `leads`, `country_guide`, and `settings` root collections, plus a password-free list of legacy user profiles for reference. It never exports old login credentials. Legacy accounts must be recreated through Supabase Auth. Check the printed counts against the old CRM. If a quota error occurs, stop and wait for quota to reset rather than repeatedly retrying.

## 5. Import and verify

The importer reads the Supabase URL/key from `.env`, signs in as an active partner, and upserts students, leads, country-guide documents, and all exported settings documents. It does not import legacy user accounts or passwords.

Review a dry run first:

```powershell
npm run supabase:import -- "C:\Users\user\Downloads\firestore-export.json"
```

Then set the partner credentials only in the current PowerShell process. Avoid placing the password in source code or a committed file:

```powershell
$env:SUPABASE_IMPORT_EMAIL = Read-Host "Partner email"
$securePassword = Read-Host "Partner password" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $env:SUPABASE_IMPORT_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
}
npm run supabase:import -- "C:\Users\user\Downloads\firestore-export.json" --apply
Remove-Item Env:\SUPABASE_IMPORT_EMAIL
Remove-Item Env:\SUPABASE_IMPORT_PASSWORD
```

Sign in to the CRM with the partner email/password. Verify student and lead counts, open a lead, log a call, reload, and confirm the call remains. Keep Firestore unchanged until the Supabase records and writes have been verified.
