-- Migration: Add scalable 2.5D combat sprite paths to public.parts_catalog
-- Follows supabase and supabase-postgres-best-practices skills.

alter table public.parts_catalog
  add column if not exists sprite_asset_path text;

update public.parts_catalog
set sprite_asset_path = 'sprites/' || slot || '/' || id || '.svg'
where id in (
  'head_stitch_skull',
  'head_brass_visor',
  'head_voltaic_crown',
  'torso_canvas_ribcage',
  'torso_boiler_plate',
  'torso_reactor_core',
  'arms_copper_hook',
  'arms_pneumatic_piston',
  'arms_tesla_catapult',
  'legs_peg_struts',
  'legs_coil_springs',
  'legs_hydraulic_walkers'
);
