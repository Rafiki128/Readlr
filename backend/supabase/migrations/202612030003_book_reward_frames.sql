-- Run this migration in the Supabase SQL Editor, or with `supabase db push`.
-- Turns the six stale pair frames into Book 2-9 reward frames (public/frames/<asset_key>.png) and orders reward frames by unlock.

-- If the backend already inserted a new frame row, carry the old row's unlocks over to it.
insert into public.user_unlocked_frames (user_id, frame_id)
select u.user_id, n.id
from (values
  ('star-striker-ring', 'starflame-ring'), ('golden-rose-ring', 'sea-dragon-coral'),
  ('blossom-wreath', 'purple-butterfly'), ('champion-shield-ring', 'fire-witch'),
  ('lavender-tiara-wreath', 'horned-mask'), ('thunder-bolt-ring', 'golden-dragon')
) as m(old_key, new_key)
join public.frames o on o.asset_key = m.old_key
join public.frames n on n.asset_key = m.new_key
join public.user_unlocked_frames u on u.frame_id = o.id
on conflict (user_id, frame_id) do nothing;

update public.learner_profiles l
set equipped_frame_id = n.id
from (values
  ('star-striker-ring', 'starflame-ring'), ('golden-rose-ring', 'sea-dragon-coral'),
  ('blossom-wreath', 'purple-butterfly'), ('champion-shield-ring', 'fire-witch'),
  ('lavender-tiara-wreath', 'horned-mask'), ('thunder-bolt-ring', 'golden-dragon')
) as m(old_key, new_key)
join public.frames o on o.asset_key = m.old_key
join public.frames n on n.asset_key = m.new_key
where l.equipped_frame_id = o.id;

delete from public.frames o
using (values
  ('star-striker-ring', 'starflame-ring'), ('golden-rose-ring', 'sea-dragon-coral'),
  ('blossom-wreath', 'purple-butterfly'), ('champion-shield-ring', 'fire-witch'),
  ('lavender-tiara-wreath', 'horned-mask'), ('thunder-bolt-ring', 'golden-dragon')
) as m(old_key, new_key), public.frames n
where o.asset_key = m.old_key and n.asset_key = m.new_key;

-- Otherwise rename the old rows in place so existing unlocks are kept.
update public.frames f
set asset_key = m.new_key
from (values
  ('star-striker-ring', 'starflame-ring'), ('golden-rose-ring', 'sea-dragon-coral'),
  ('blossom-wreath', 'purple-butterfly'), ('champion-shield-ring', 'fire-witch'),
  ('lavender-tiara-wreath', 'horned-mask'), ('thunder-bolt-ring', 'golden-dragon')
) as m(old_key, new_key)
where f.asset_key = m.old_key;

update public.frames f
set name = v.name, design_notes = v.design_notes
from (values
  ('starflame-ring', 'Starflame Ring', 'Image frame, Book 2 reward. Red flame to violet starlight swirl.'),
  ('sea-dragon-coral', 'Sea Dragon Coral', 'Image frame, Book 3 reward. Turquoise sea dragon with gold and red charms.'),
  ('purple-butterfly', 'Purple Butterfly', 'Image frame, Book 4 reward. Glowing violet ring with butterflies.'),
  ('fire-witch', 'Fire Witch', 'Image frame, Book 6 reward. Red roses, ribbons, gold gears and flames.'),
  ('horned-mask', 'Horned Mask', 'Image frame, Book 7 reward. Dark ring with blue ribbons and a horned mask.'),
  ('golden-dragon', 'Golden Dragon', 'Image frame, Book 9 reward. Gold dragon over a starry purple ring.')
) as v(asset_key, name, design_notes)
where f.asset_key = v.asset_key;

update public.frames f
set sort_order = v.sort_order
from (values
  ('purple-heart', 10), ('ice-crystal', 11), ('purple-star', 12), ('starflame-ring', 13),
  ('sea-dragon-coral', 14), ('purple-butterfly', 15), ('fire-and-water', 16), ('fire-witch', 17),
  ('horned-mask', 18), ('red-ring', 19), ('golden-dragon', 20), ('purple-dragon', 21)
) as v(asset_key, sort_order)
where f.asset_key = v.asset_key;
