create or replace function public.get_timeline_snapshot(
  p_selected_event_id text default null,
  p_lookback_cutoff timestamp with time zone default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_current_user_barista boolean := false;
  v_events jsonb;
  v_participants jsonb;
begin
  if v_uid is not null then
    v_is_admin := coalesce(public.is_admin_user(v_uid), false);
    select exists (
      select 1 from public.barista_users b where b.user_id = v_uid
    ) into v_is_current_user_barista;
  end if;

  with filtered_events as (
    select
      e.id,
      e.title,
      e.starts_at,
      e.duration_minutes,
      e.tag,
      e.visibility,
      e.created_by,
      e.published_by_admin,
      e.note,
      e.is_archived,
      e.deleted_at,
      es.manual_player_count
    from public.events e
    left join public.event_settings es on es.event_id = e.id
    where (
      v_is_admin
      or e.visibility = 'public'
      or (v_uid is not null and e.created_by = v_uid)
      or (
        p_selected_event_id is not null
        and e.id = p_selected_event_id
        and e.is_archived is not true
        and e.deleted_at is null
      )
      or (
        v_uid is not null
        and exists (
          select 1 from public.registrations r
          where r.event_id = e.id and r.user_id = v_uid
        )
      )
    )
    and (
      case
        when p_selected_event_id is not null then e.id = p_selected_event_id
        else (
          (
            e.is_archived is not true
            and (p_lookback_cutoff is null or e.starts_at >= p_lookback_cutoff)
          )
          or (
            coalesce(e.is_archived, false) = true
            and v_uid is not null
            and (v_is_admin or e.created_by = v_uid)
          )
        )
      end
    )
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', fe.id,
        'title', fe.title,
        'starts_at', fe.starts_at,
        'duration_minutes', fe.duration_minutes,
        'tag', fe.tag,
        'visibility', fe.visibility,
        'created_by', fe.created_by,
        'published_by_admin', fe.published_by_admin,
        'note', fe.note,
        'is_archived', fe.is_archived,
        'deleted_at', fe.deleted_at,
        'manual_player_count', fe.manual_player_count,
        'has_coffee_cart', coalesce(agg.has_coffee_cart, false),
        'player_count', coalesce(agg.player_count, 0),
        'barista_with_cart_count', coalesce(agg.barista_with_cart_count, 0)
      )
      order by fe.starts_at asc
    ),
    '[]'::jsonb
  )
  into v_events
  from filtered_events fe
  left join lateral (
    select
      bool_or(coalesce(r.brings_coffee_cart, false) and b.user_id is not null) as has_coffee_cart,
      count(*) filter (
        where not (coalesce(r.brings_coffee_cart, false) and b.user_id is not null)
      )::int as player_count,
      count(*) filter (
        where coalesce(r.brings_coffee_cart, false) and b.user_id is not null
      )::int as barista_with_cart_count
    from public.registrations r
    left join public.barista_users b on b.user_id = r.user_id
    where r.event_id = fe.id
  ) agg on true;

  with filtered_events as (
    select e.id
    from public.events e
    where (
      v_is_admin
      or e.visibility = 'public'
      or (v_uid is not null and e.created_by = v_uid)
      or (
        p_selected_event_id is not null
        and e.id = p_selected_event_id
        and e.is_archived is not true
        and e.deleted_at is null
      )
      or (
        v_uid is not null
        and exists (
          select 1 from public.registrations r
          where r.event_id = e.id and r.user_id = v_uid
        )
      )
    )
    and (
      case
        when p_selected_event_id is not null then e.id = p_selected_event_id
        else (
          (
            e.is_archived is not true
            and (p_lookback_cutoff is null or e.starts_at >= p_lookback_cutoff)
          )
          or (
            coalesce(e.is_archived, false) = true
            and v_uid is not null
            and (v_is_admin or e.created_by = v_uid)
          )
        )
      end
    )
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'event_id', r.event_id,
        'user_id', r.user_id,
        'nickname', p.nickname,
        'rating', p.rating,
        'brings_coffee_cart', coalesce(r.brings_coffee_cart, false) and (b.user_id is not null),
        'has_pieces', coalesce(r.has_pieces, false),
        'has_clock', coalesce(r.has_clock, false),
        'attended', coalesce(r.attended, false),
        'is_barista', (b.user_id is not null)
      )
    ),
    '[]'::jsonb
  )
  into v_participants
  from public.registrations r
  join filtered_events fe on fe.id = r.event_id
  left join public.barista_users b on b.user_id = r.user_id
  left join public.profiles p on p.id = r.user_id;

  return jsonb_build_object(
    'current_user_is_barista', v_is_current_user_barista,
    'events', v_events,
    'participants', v_participants
  );
end;
$function$;
