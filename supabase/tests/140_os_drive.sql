-- Drive: owner-with-MFA only, in the tables and in the bucket.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.folders (id, name) values ('00000000-0000-0000-0000-0000000000d1', 'Private');
insert into os.files (id, folder_id, name, size) values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1', 'passport.pdf', 1000);
insert into storage.objects (bucket_id, name) values ('os-files', '00000000-0000-0000-0000-0000000000d2');
insert into storage.buckets (id, name, public) values ('other', 'other', true);
insert into storage.objects (bucket_id, name) values ('other', 'public.png');

do $$ begin
  assert (select not public and file_size_limit = 52428800 from storage.buckets where id = 'os-files'), 'the bucket is private with a 50 MB limit';
end $$;

-- 1. Visitors: no tables, no objects.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.files;
    raise exception 'anon must not read os.files';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from storage.objects where bucket_id = 'os-files') = 0, 'anon sees no stored files';
end $$;
reset role;

-- 2. Password-only owner and a stranger: nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.files) = 0, 'aal1 sees no files';
  assert (select count(*) from storage.objects where bucket_id = 'os-files') = 0, 'aal1 sees no stored files';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'os-files') = 0, 'a stranger sees no stored files';
  delete from storage.objects where bucket_id = 'os-files';
  begin
    insert into storage.objects (bucket_id, name) values ('os-files', '00000000-0000-0000-0000-0000000000ff');
    raise exception 'a stranger must not upload';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'os-files') = 1, 'a stranger could not delete stored files';
end $$;

-- 3. The owner.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare child uuid;
begin
  assert (select count(*) from os.files) = 1 and (select count(*) from storage.objects where bucket_id = 'os-files') = 1, 'the owner sees files';
  insert into storage.objects (bucket_id, name) values ('os-files', '00000000-0000-0000-0000-0000000000d3');
  begin
    insert into storage.objects (bucket_id, name) values ('os-files', 'folder/../../evil.html');
    raise exception 'object names must be file ids';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into os.files (name, size) values ('huge.mov', 60000000);
    raise exception 'files over 50 MB are refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.files (name) values ('a/b.txt');
    raise exception 'slashes in names are refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.folders (name) values ('Private');
    raise exception 'two top-level folders with one name';
  exception when unique_violation then null;
  end;
  insert into os.folders (name, parent_id) values ('Inside', '00000000-0000-0000-0000-0000000000d1') returning id into child;
  begin
    update os.folders set parent_id = child where id = '00000000-0000-0000-0000-0000000000d1';
    raise exception 'a folder must not go inside its own child';
  exception when check_violation then null;
  end;
  begin
    delete from os.folders where id = '00000000-0000-0000-0000-0000000000d1';
    raise exception 'a folder with things in it must not be deleted';
  exception when foreign_key_violation then null;
  end;
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
