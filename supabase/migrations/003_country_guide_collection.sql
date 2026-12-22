alter table public.crm_records
  drop constraint if exists crm_records_collection_check;

alter table public.crm_records
  add constraint crm_records_collection_check
  check (collection in ('students', 'leads', 'country_guide', 'settings'));
