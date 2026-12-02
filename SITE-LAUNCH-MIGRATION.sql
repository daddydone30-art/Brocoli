-- One-time site launch gate migration for RollFlip.
-- Run this in the SAME Supabase project configured for the Node server.
-- The countdown starts when this migration first adds site_launch_at.
-- Existing site_launch_at / approval values are preserved on repeat runs.

alter table public.upgrader_tax_settings
  add column if not exists site_launch_at timestamptz not null default now(),
  add column if not exists site_release_approved boolean not null default false,
  add column if not exists site_release_approved_at timestamptz,
  add column if not exists site_release_approved_by text;

insert into public.upgrader_tax_settings (id, tax_percent, owner_roblox_id)
values (1, 0, '12068706175')
on conflict (id) do nothing;

alter table public.upgrader_tax_settings enable row level security;
grant select, insert, update, delete on public.upgrader_tax_settings to service_role;
