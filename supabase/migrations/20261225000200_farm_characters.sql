alter table public.farm_upgrade_settings drop constraint farm_upgrade_settings_key_check;
alter table public.farm_upgrade_settings add constraint farm_upgrade_settings_key_check check (key ~ '^(house-[2-5]|crop-thief-(potato|turnip|carrot|tomato|pumpkin)|character-owner-(woman|man))$');
insert into public.farm_upgrade_settings(key,price) values ('character-owner-woman',25000),('character-owner-man',25000) on conflict do nothing;
create table public.farm_characters (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 selected text not null default 'gardener-man',
 unlocked text[] not null default '{}'
);
alter table public.farm_characters enable row level security;
revoke all on public.farm_characters from anon, authenticated;
grant select on public.farm_characters to authenticated;
create policy character_owner_read on public.farm_characters for select to authenticated using(owner_id=(select auth.uid()));
create function public.farm_choose_character(outfit text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 wardrobe public.farm_characters%rowtype;
 cost integer;
 balance bigint;
begin
 if me is null or outfit is null or outfit not in ('gardener-man','gardener-woman','owner-man','owner-woman') then raise exception 'Invalid character'; end if;
 perform pg_advisory_xact_lock(hashtextextended(me::text,0));
 select coalesce((snapshot->>'gold')::bigint,0) into balance from public.farms where owner_id=me for update;
 if not found then raise exception 'Farm missing'; end if;
 insert into public.farm_characters(owner_id) values(me) on conflict do nothing;
 select * into wardrobe from public.farm_characters where owner_id=me for update;
 if outfit like 'owner-%' and not outfit=any(wardrobe.unlocked) then
   select price into cost from public.farm_upgrade_settings where key='character-'||outfit;
   if cost is null or balance<cost then raise exception 'Not enough gold'; end if;
   balance:=balance-cost;
   update public.farms set snapshot=snapshot||jsonb_build_object('gold',balance,'saveSource','character'),updated_at=now() where owner_id=me;
   wardrobe.unlocked:=array_append(wardrobe.unlocked,outfit);
 end if;
 update public.farm_characters set selected=outfit,unlocked=wardrobe.unlocked where owner_id=me;
 return jsonb_build_object('selected',outfit,'unlocked',wardrobe.unlocked,'gold',balance);
end $$;
revoke all on function public.farm_choose_character(text) from public,anon;
grant execute on function public.farm_choose_character(text) to authenticated;
