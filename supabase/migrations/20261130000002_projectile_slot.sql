-- Migration: Add 5th equippable slot ('projectile'), projectile_config metadata,
-- 3 balanced projectile archetypes (Normal / Rare / Unique), and backfill player loadouts.

-- 1. Expand parts_catalog slot constraint and add projectile_config jsonb column.
alter table public.parts_catalog
  drop constraint if exists parts_catalog_slot_check;

alter table public.parts_catalog
  add constraint parts_catalog_slot_check
  check (slot in ('head', 'torso', 'arms', 'legs', 'projectile'));

alter table public.parts_catalog
  add column if not exists projectile_config jsonb;

alter table public.parts_catalog
  drop constraint if exists parts_catalog_projectile_config_check;

alter table public.parts_catalog
  add constraint parts_catalog_projectile_config_check
  check (slot <> 'projectile' or projectile_config is not null);

-- 2. Seed 3 projectile parts (Normal starter, Rare demolition missile, Unique voltaic cluster).
insert into public.parts_catalog (
  id, name, slot, rarity, asset_path, card_asset_path, sprite_asset_path,
  description, hp_delta, atk_delta, def_delta, mov_delta, trait,
  projectile_config, is_starter, is_active
)
values
  (
    'proj_frank_bomb',
    'Bomba Frankenstein',
    'projectile',
    'normal',
    'parts/projectile/proj_frank_bomb.svg',
    null,
    'sprites/projectile/proj_frank_bomb.svg',
    'Carga esferica de hierro remachado con mecha de cobre. Trayectoria parabolica equilibrada.',
    0, 0, 0, 0,
    null,
    '{"archetype":"bomb","gravityScale":1,"speedScale":1,"blastRadius":64,"damageMultiplier":1,"clusterCount":0}'::jsonb,
    true, true
  ),
  (
    'proj_copper_missile',
    'Misil Demoledor de Cobre',
    'projectile',
    'rare',
    'parts/projectile/proj_copper_missile.svg',
    null,
    'sprites/projectile/proj_copper_missile.svg',
    'Cohete propulsado de trayectoria mas tensa y gran crater (+47% radio) para demoler islas, a cambio de -20% dano.',
    0, 1, 0, -1,
    null,
    '{"archetype":"missile","gravityScale":0.58,"speedScale":1.22,"blastRadius":94,"damageMultiplier":0.8,"clusterCount":0}'::jsonb,
    false, true
  ),
  (
    'proj_voltaic_cluster',
    'Racimo Voltaico',
    'projectile',
    'unique',
    'parts/projectile/proj_voltaic_cluster.svg',
    null,
    'sprites/projectile/proj_voltaic_cluster.svg',
    'Capsula de contencion voltaica que se fragmenta en 3 micro-cargas electricas al impactar.',
    0, 1, 0, 0,
    '{"id":"voltaic_split","name":"Fragmentacion Voltaica","description":"Al impactar se divide en 3 micro-cargas electricas que rebotan y detonan en cascada.","effectType":"cluster_split_count","effectValue":3}'::jsonb,
    '{"archetype":"cluster","gravityScale":1,"speedScale":1,"blastRadius":48,"damageMultiplier":0.55,"clusterCount":3,"subBlastRadius":38,"subDamageMultiplier":0.48}'::jsonb,
    false, true
  )
on conflict (id) do update
set
  name = excluded.name,
  slot = excluded.slot,
  rarity = excluded.rarity,
  asset_path = excluded.asset_path,
  card_asset_path = excluded.card_asset_path,
  sprite_asset_path = excluded.sprite_asset_path,
  description = excluded.description,
  hp_delta = excluded.hp_delta,
  atk_delta = excluded.atk_delta,
  def_delta = excluded.def_delta,
  mov_delta = excluded.mov_delta,
  trait = excluded.trait,
  projectile_config = excluded.projectile_config,
  is_starter = excluded.is_starter,
  is_active = excluded.is_active;

-- 3. Add projectile_part_id FK column + index on user_loadouts and backfill existing players.
alter table public.user_loadouts
  add column if not exists projectile_part_id text
  references public.parts_catalog (id) on delete restrict;

create index if not exists idx_user_loadouts_projectile
  on public.user_loadouts (projectile_part_id);

insert into public.user_inventory (user_id, part_id, quantity)
select id, 'proj_frank_bomb', 1
from public.profiles
on conflict (user_id, part_id) do nothing;

update public.user_loadouts
set projectile_part_id = 'proj_frank_bomb'
where projectile_part_id is null;

alter table public.user_loadouts
  alter column projectile_part_id set not null;
