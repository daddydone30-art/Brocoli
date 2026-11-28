-- Upgrade older installations too: their original CHECK constraint may reject Titanic/Gargantuan.
do $$
declare
 c record;
begin
 for c in
  select conname
  from pg_constraint
  where conrelid='public.upgrader_house_stock'::regclass
    and contype='c'
    and pg_get_constraintdef(oid) ilike '%category%'
 loop
  execute format('alter table public.upgrader_house_stock drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.upgrader_house_stock
 add constraint upgrader_house_stock_category_check
 check (category in ('Gems','Gargantuan','Titanic','Huge'));

-- Drop legacy signatures so PostgREST can resolve the new named 8-argument RPC.
drop function if exists public.rollflip_upgrader_roll(text,text,text,numeric,text);
drop function if exists public.rollflip_upgrader_roll(text,text,text,numeric,text,numeric,text);
drop function if exists public.rollflip_upgrader_roll(text,text,text,numeric,text,numeric,text,numeric);

create function public.rollflip_upgrader_roll(
 p_player_id text,p_start_kind text,p_start_item_id text,p_start_gems numeric,p_target_key text,p_chance numeric,p_reward_id text,p_target_gems numeric
) returns table(won boolean,remaining_stock numeric,new_balance numeric,new_inventory jsonb,tax_percent numeric,tax_amount numeric,net_value numeric,owner_balance numeric)
language plpgsql security definer set search_path=public
as $rollflip_upgrader_roll$
declare
 v_user public.users%rowtype;v_owner public.users%rowtype;v_stock public.upgrader_house_stock%rowtype;v_inventory jsonb;v_balance numeric;
 v_start_item jsonb;v_start_value numeric;v_target_value numeric;v_tax_percent numeric:=0;v_owner_id text:='12068706175';v_tax_amount numeric:=0;v_net_value numeric:=0;
 v_owner_balance numeric:=null;v_expected_chance numeric;v_won boolean;
 v_loss_item_key text;v_loss_name text;v_loss_category text;v_loss_image text;
begin
 if p_player_id is null or p_start_kind not in ('pet','gems') or p_target_key is null or p_target_key='' or p_reward_id is null or p_reward_id=''
  or p_chance is null or p_chance<=0 or p_chance>66 then raise exception using errcode='22023',message='Invalid Upgrader roll';end if;
 select settings.tax_percent, settings.owner_roblox_id
   into v_tax_percent, v_owner_id
   from public.upgrader_tax_settings as settings
  where settings.id = 1;
 if not found then v_tax_percent:=0;v_owner_id:='12068706175';end if;
 if v_tax_percent<0 or v_tax_percent>50 then raise exception using errcode='22023',message='Invalid tax setting';end if;
 perform roblox_id from public.users where roblox_id=p_player_id or (v_tax_percent>0 and p_player_id<>v_owner_id and roblox_id=v_owner_id) order by roblox_id for update;
 select * into v_user from public.users where roblox_id=p_player_id;
 if not found then raise exception using errcode='P0002',message='Player account not found';end if;
 if v_tax_percent>0 and p_player_id<>v_owner_id then select * into v_owner from public.users where roblox_id=v_owner_id;if not found then raise exception using errcode='P0002',message='Owner RollFlip account not found';end if;end if;
 v_inventory:=coalesce(v_user.inventory,'[]'::jsonb);v_balance:=v_user.balance;
 if p_start_kind='gems' then
  if p_start_gems is null or p_start_gems<>trunc(p_start_gems) or p_start_gems<1 then raise exception using errcode='22023',message='Enter a whole gem starting amount';end if;
  if v_balance<p_start_gems then raise exception using errcode='22023',message='Not enough gems for this Upgrader attempt';end if;
  v_start_value:=p_start_gems;v_balance:=v_balance-p_start_gems;
 else
  if p_start_item_id is null or p_start_item_id='' then raise exception using errcode='22023',message='Choose a pet from your inventory';end if;
  select e.item into v_start_item from jsonb_array_elements(v_inventory) e(item) where e.item->>'id'=p_start_item_id limit 1;
  if v_start_item is null then raise exception using errcode='P0002',message='Starting pet is no longer in your inventory';end if;
  v_start_value:=coalesce(nullif(v_start_item->>'val','')::numeric,nullif(v_start_item->>'value','')::numeric,0);
  if v_start_value<1 or v_start_value<>trunc(v_start_value) then raise exception using errcode='22023',message='This pet has no verified gem value; set its RAP or a manual value before upgrading';end if;
  select coalesce(jsonb_agg(e.item),'[]'::jsonb) into v_inventory from jsonb_array_elements(v_inventory) e(item) where e.item->>'id'<>p_start_item_id;
 end if;
 select * into v_stock from public.upgrader_house_stock where item_key=p_target_key for update;
 if not found or v_stock.quantity<=0 then raise exception using errcode='P0002',message='Target is out of stock';end if;
 if v_stock.category='Gems' then
  if p_target_gems is null or p_target_gems<>trunc(p_target_gems) or p_target_gems<1 or p_target_gems>v_stock.value then
   raise exception using errcode='22023',message='Choose a whole gem prize within the available house stock';
  end if;
  v_target_value:=p_target_gems;
 else
  v_target_value:=v_stock.value;
 end if;
 if v_target_value<=v_start_value then raise exception using errcode='22023',message='The target must be worth more than the starting item';end if;
 v_expected_chance:=least(66,95*v_start_value/v_target_value);
 if abs(p_chance-v_expected_chance)>0.01 then raise exception using errcode='22023',message='Upgrade odds do not match the item values; refresh and try again';end if;
 if v_stock.category='Huge' and p_chance>60 then raise exception using errcode='22023',message='Huge target odds cannot exceed 60 percent';end if;
 v_net_value:=v_target_value;v_won:=random()*100<p_chance;
 if v_won then
  if p_player_id<>v_owner_id and v_tax_percent>0 then v_tax_amount:=floor(v_target_value*v_tax_percent/100);end if;
  v_net_value:=v_target_value-v_tax_amount;
  if v_stock.category='Gems' then v_balance:=v_balance+v_net_value;
  else v_inventory:=v_inventory||jsonb_build_array(jsonb_build_object('id',p_reward_id,'name',v_stock.item_name,'type',v_stock.category,'val',v_net_value,'imageUrl',v_stock.image_url));end if;
  if v_tax_amount>0 then update public.users set balance=balance+v_tax_amount where roblox_id=v_owner_id returning balance into v_owner_balance;
  elsif p_player_id=v_owner_id then v_owner_balance:=v_balance;end if;
  insert into public.upgrader_tax_events(roll_id,player_roblox_id,player_username,owner_roblox_id,target_name,target_category,gross_value,tax_percent,tax_amount,net_value)
   values(p_reward_id,p_player_id,v_user.username,v_owner_id,v_stock.item_name,v_stock.category,v_target_value,case when p_player_id=v_owner_id then 0 else v_tax_percent end,v_tax_amount,v_net_value);
  if v_stock.category='Gems' then
   update public.upgrader_house_stock set value=greatest(value-v_target_value,0),quantity=case when value-v_target_value>0 then 1 else 0 end,updated_at=now() where item_key=p_target_key;
  else
   update public.upgrader_house_stock set quantity=quantity-1,updated_at=now() where item_key=p_target_key;
  end if;
 end if;

 -- The starting stake is spent on every attempt, so return it to shared stock atomically.
 if p_start_kind='gems' then
  select item_key into v_loss_item_key from public.upgrader_house_stock
   where category='Gems' and lower(item_name)='gems' order by updated_at desc limit 1 for update;
  if v_loss_item_key is null then
   insert into public.upgrader_house_stock as pool(item_key,item_name,category,value,quantity,image_url,value_source,updated_by,updated_at)
    values(md5('Gems:gems'),'Gems','Gems',p_start_gems,1,'/img/gem.png','Player loss','system',now())
   on conflict(item_key) do update set value=pool.value+excluded.value,quantity=1,updated_at=now();
  else
   update public.upgrader_house_stock set value=value+p_start_gems,quantity=1,updated_at=now() where item_key=v_loss_item_key;
  end if;
 else
  v_loss_name:=trim(coalesce(v_start_item->>'name',''));
  v_loss_category:=case
   when lower(coalesce(v_start_item->>'type','')) like '%gargantuan%' or v_loss_name ilike 'Gargantuan %' then 'Gargantuan'
   when lower(coalesce(v_start_item->>'type','')) like '%titanic%' or v_loss_name ilike 'Titanic %' then 'Titanic'
   when lower(coalesce(v_start_item->>'type','')) like '%huge%' or v_loss_name ilike 'Huge %' then 'Huge'
   else null end;
  if v_loss_name='' or v_loss_category is null then
   raise exception using errcode='22023',message='The starting pet is missing its PS99 Huge, Titanic or Gargantuan category. Refresh its inventory and retry.';
  end if;
  v_loss_image:=coalesce(nullif(v_start_item->>'imageUrl',''),nullif(v_start_item->>'image',''),'');
  select item_key into v_loss_item_key from public.upgrader_house_stock
   where category=v_loss_category and lower(item_name)=lower(v_loss_name) order by updated_at desc limit 1 for update;
  if v_loss_item_key is null then
   insert into public.upgrader_house_stock as pool(item_key,item_name,category,value,quantity,image_url,value_source,updated_by,updated_at)
    values(md5(v_loss_category||':'||lower(v_loss_name)),v_loss_name,v_loss_category,v_start_value,1,v_loss_image,'Player loss','system',now())
   on conflict(item_key) do update set quantity=pool.quantity+1,updated_at=now();
  else
   update public.upgrader_house_stock set quantity=quantity+1,updated_at=now() where item_key=v_loss_item_key;
  end if;
 end if;
 select quantity into remaining_stock from public.upgrader_house_stock where item_key=p_target_key;
 update public.users set inventory=v_inventory,balance=v_balance where roblox_id=p_player_id;
 if p_player_id=v_owner_id then v_owner_balance:=v_balance;end if;
 return query select v_won,remaining_stock,v_balance,v_inventory,case when p_player_id=v_owner_id then 0 else v_tax_percent end,v_tax_amount,v_net_value,v_owner_balance;
end;
$rollflip_upgrader_roll$;

revoke all on function public.rollflip_upgrader_roll(text,text,text,numeric,text,numeric,text,numeric) from public,anon,authenticated;
grant execute on function public.rollflip_upgrader_roll(text,text,text,numeric,text,numeric,text,numeric) to service_role;
notify pgrst, 'reload schema';
