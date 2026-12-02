-- Read-only schema fingerprint (scripts/schema-fingerprint.mjs): one row per database object with a hash of
-- its definition. Two projects built from the same migrations produce the same rows (extension versions may
-- differ with the platform's Postgres image and are reported separately).
with objs as (
  select 'table' as kind, c.relname::text as name,
         md5(string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull || ':' ||
                        coalesce(pg_get_expr(d.adbin, d.adrelid), ''), ',' order by a.attnum)) || ':rls=' || c.relrowsecurity as h
  from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
  group by c.relname, c.relrowsecurity
  union all
  select 'view', c.relname::text, md5(pg_get_viewdef(c.oid) || '|' || coalesce(array_to_string(c.reloptions, ','), ''))
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
  union all
  select 'constraint', conrelid::regclass::text || '.' || conname, md5(pg_get_constraintdef(oid))
  from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select 'index', c.relname::text, md5(pg_get_indexdef(i.indexrelid))
  from pg_index i join pg_class c on c.oid = i.indexrelid where c.relnamespace = 'public'::regnamespace
  union all
  select 'policy', schemaname || '.' || tablename || '.' || policyname,
         md5(coalesce(qual, '') || '|' || coalesce(with_check, '') || '|' || cmd || '|' || array_to_string(roles, ','))
  from pg_policies where schemaname in ('public', 'storage')
  union all
  select 'function', p.oid::regprocedure::text,
         md5(pg_get_functiondef(p.oid) || '|' || coalesce(array_to_string(p.proacl, ','), ''))
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
  union all
  select 'trigger', c.relname || '.' || t.tgname, md5(pg_get_triggerdef(t.oid))
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
  union all
  select 'grant', c.relname::text, md5(coalesce(array_to_string(c.relacl, ','), ''))
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S')
  union all
  select 'enum', t.typname::text, md5(string_agg(e.enumlabel, ',' order by e.enumsortorder))
  from pg_type t join pg_enum e on e.enumtypid = t.oid where t.typnamespace = 'public'::regnamespace group by t.typname
  union all
  select 'bucket', b.id, md5(b.public::text || '|' || coalesce(b.file_size_limit::text, '') || '|' ||
                             coalesce(array_to_string(b.allowed_mime_types, ','), ''))
  from storage.buckets b
  union all
  select 'extension', extname::text, extversion from pg_extension
)
select kind, name, h from objs order by kind, name;
