create or replace function public.coop_join(target uuid) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
  if me is null or me=target then raise exception 'Invalid user'; end if;
  perform 1 from public.coop_rooms where owner_id=target for update;
  if not found then raise exception 'Room closed'; end if;
  if not exists(select 1 from public.friend_requests f where f.status='accepted' and
    ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))) then raise exception 'Friends only'; end if;
  delete from public.coop_members where owner_id=target and seen_at<now()-interval '30 seconds';
  if not exists(select 1 from public.coop_members where owner_id=target and member_id=me)
    and (select count(*) from public.coop_members where owner_id=target)>=3 then raise exception 'Room full'; end if;
  insert into public.coop_members(owner_id,member_id) values(target,me)
    on conflict(owner_id,member_id) do update set seen_at=now();
end; $$;
create or replace function public.coop_request(target uuid, action text, tile_col integer, tile_row integer, seed text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); permitted text[];
begin
  if me is null or me=target then raise exception 'Invalid user'; end if;
  if not exists(select 1 from public.coop_rooms where owner_id=target and opened_at>now()-interval '30 seconds') then raise exception 'Host offline'; end if;
  select allowed_tools into permitted from public.coop_rooms where owner_id=target;
  if permitted is null or not(action=any(permitted)) then raise exception 'Action not allowed'; end if;
  if not exists(select 1 from public.coop_members where owner_id=target and member_id=me and seen_at>now()-interval '30 seconds') then raise exception 'Join room first'; end if;
  if not exists(select 1 from public.friend_requests f where f.status='accepted' and
    ((f.sender_id=me and f.recipient_id=target) or (f.recipient_id=me and f.sender_id=target))) then raise exception 'Friends only'; end if;
  if tile_col not between 4 and 16 or tile_row not between 10 and 20 or tile_col=10 or tile_row in (13,17)
    or action not in ('hoe','seed','water','harvest') then raise exception 'Invalid action'; end if;
  insert into public.coop_commands(owner_id,sender_id,tool,col,row,seed_id) values(target,me,action,tile_col,tile_row,seed);
end; $$;
