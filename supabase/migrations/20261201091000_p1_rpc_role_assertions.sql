-- Phase 1 (Integrity foundation). Function bodies are the live definitions from the test project
-- (equal to migrations 20260530195450..20260629170000) with only the marked change, so behaviour is preserved.
-- T018: every existing mutation RPC asserts the caller's role first (contracts/authorization-matrix.md).
-- Read-only candidate RPCs require company membership only. Follow-up RPCs report foreign ids as
-- not_found (SC-009) instead of 42501.

CREATE OR REPLACE FUNCTION public.archive_customer(p_customer_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS customers
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_customer public.customers;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Customer not found'
      using errcode = 'P0002';
  end if;

  if v_customer.archived_at is not null then
    return v_customer;
  end if;

  update public.customers
  set archived_at = now(),
      archived_by = auth.uid(),
      archive_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_customer_id
  returning * into v_customer;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    reason,
    metadata
  )
  values (
    v_customer.company_id,
    'customer',
    v_customer.id,
    'archived',
    auth.uid(),
    nullif(trim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'name', v_customer.name,
      'status', v_customer.status,
      'risk_level', v_customer.risk_level
    )
  );

  return v_customer;
end;
$function$;

CREATE OR REPLACE FUNCTION public.archive_quote(p_quote_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
      and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.archived_at is not null then
    return v_quote;
  end if;

  -- If accepted, cannot archive (must have been invoiced or explicitly cancelled)
  if v_quote.status = 'accepted' then
    if exists (select 1 from public.invoices where quote_id = p_quote_id) then
      raise exception 'Cannot archive an accepted quote that has been invoiced. Invoice status must be paid/cancelled first.'
        using errcode = '55000';
    else
      raise exception 'An accepted quote must be invoiced before archiving'
        using errcode = '55000';
    end if;
  end if;

  -- Can archive any non-invoiced quote in draft, sent, follow_up, or rejected state
  if exists (select 1 from public.invoices where quote_id = p_quote_id) then
    raise exception 'Cannot archive a quote that has an invoice'
      using errcode = '55000';
  end if;

  update public.quotes
  set archived_at = now(),
      archived_by = auth.uid(),
      archive_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_quote_id
  returning * into v_quote;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    reason,
    metadata
  )
  values (
    v_quote.company_id,
    'quote',
    v_quote.id,
    'archived',
    auth.uid(),
    nullif(trim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'quote_number', v_quote.quote_number,
      'status', v_quote.status,
      'total', v_quote.total
    )
  );

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_follow_up(p_company_id uuid, p_customer_id uuid, p_status text DEFAULT 'new'::text, p_priority text DEFAULT 'medium'::text, p_channel text DEFAULT 'whatsapp'::text, p_message text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_promised_date date DEFAULT NULL::date, p_next_action_date date DEFAULT NULL::date, p_invoice_id uuid DEFAULT NULL::uuid, p_quote_id uuid DEFAULT NULL::uuid, p_language text DEFAULT NULL::text, p_tone text DEFAULT NULL::text)
 RETURNS follow_ups
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_followup public.follow_ups;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null or v_company_id <> p_company_id then
    raise exception 'Not allowed to create follow-up for this company'
      using errcode = 'P0002', detail = 'not_found';
  end if;

  -- Validate customer belongs to company
  if not exists (
    select 1 from public.customers
    where id = p_customer_id and company_id = v_company_id
  ) then
    raise exception 'Customer not found for current company'
      using errcode = 'P0002', detail = 'not_found';
  end if;

  -- Validate invoice if provided
  if p_invoice_id is not null and not exists (
    select 1 from public.invoices
    where id = p_invoice_id and company_id = v_company_id
  ) then
    raise exception 'Invoice not found for current company'
      using errcode = 'P0002', detail = 'not_found';
  end if;

  -- Validate quote if provided
  if p_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = p_quote_id and company_id = v_company_id
  ) then
    raise exception 'Quote not found for current company'
      using errcode = 'P0002', detail = 'not_found';
  end if;

  insert into public.follow_ups (
    company_id,
    customer_id,
    status,
    priority,
    channel,
    message,
    note,
    promised_date,
    next_action_date,
    invoice_id,
    quote_id,
    language,
    tone,
    created_by
  )
  values (
    v_company_id,
    p_customer_id,
    p_status::public.followup_status,
    p_priority::public.followup_priority,
    p_channel,
    p_message,
    p_note,
    p_promised_date,
    p_next_action_date,
    p_invoice_id,
    p_quote_id,
    p_language,
    p_tone,
    auth.uid()
  )
  returning * into v_followup;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'follow_up',
    v_followup.id,
    'created',
    auth.uid(),
    jsonb_build_object(
      'customer_id', p_customer_id,
      'status', p_status,
      'priority', p_priority,
      'channel', p_channel
    )
  );

  return v_followup;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_follow_up(p_followup_id uuid, p_status text DEFAULT NULL::text, p_priority text DEFAULT NULL::text, p_message text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_promised_date date DEFAULT NULL::date, p_next_action_date date DEFAULT NULL::date, p_sent_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS follow_ups
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_followup public.follow_ups;
  v_old_status text;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = 'P0002', detail = 'not_found';
  end if;

  select * into v_followup
  from public.follow_ups
  where id = p_followup_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Follow-up not found'
      using errcode = 'P0002';
  end if;

  v_old_status := v_followup.status;

  update public.follow_ups
  set status = coalesce(p_status::public.followup_status, status),
      priority = coalesce(p_priority::public.followup_priority, priority),
      message = coalesce(p_message, message),
      note = coalesce(p_note, note),
      promised_date = coalesce(p_promised_date, promised_date),
      next_action_date = coalesce(p_next_action_date, next_action_date),
      sent_at = coalesce(p_sent_at, sent_at)
  where id = p_followup_id
  returning * into v_followup;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'follow_up',
    p_followup_id,
    'updated',
    auth.uid(),
    jsonb_build_object(
      'status_changed', v_old_status <> coalesce(p_status, v_old_status),
      'old_status', v_old_status,
      'new_status', coalesce(p_status, v_old_status)
    )
  );

  return v_followup;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_follow_up(p_followup_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_followup public.follow_ups;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select * into v_followup
  from public.follow_ups
  where id = p_followup_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Follow-up not found'
      using errcode = 'P0002';
  end if;

  delete from public.follow_ups where id = p_followup_id;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id
  )
  values (
    v_company_id,
    'follow_up',
    p_followup_id,
    'deleted',
    auth.uid()
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_quote_with_lines(p_company_id uuid, p_customer_id uuid, p_project_name text, p_notes text, p_conditions text, p_discount numeric, p_transport numeric, p_installation numeric, p_tax_rate numeric, p_created_by uuid, p_quote_type text, p_parent_quote_id uuid, p_lines jsonb)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric := coalesce(p_tax_rate, 0);
  v_subtotal numeric;
  v_base numeric;
  v_tax_amount numeric;
  v_total numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null or v_company_id <> p_company_id then
    raise exception 'Invalid company context' using errcode = '42501';
  end if;

  if not exists (select 1 from public.customers where id = p_customer_id and company_id = v_company_id) then
    raise exception 'Customer not found for current company' using errcode = '42501';
  end if;

  if p_parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = p_parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company' using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value)
    where line.value ? 'product_id'
      and nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid
          and p.company_id = v_company_id
      )
  ) then
    raise exception 'Product not found for current company' using errcode = '42501';
  end if;

  select coalesce(sum(public.quote_line_total_from_jsonb(line.value)), 0)
    into v_subtotal
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value);

  v_base := v_subtotal - v_discount + v_transport + v_installation;
  v_tax_amount := v_base * (v_tax_rate / 100);
  v_total := v_base + v_tax_amount;

  insert into public.quotes (
    company_id, customer_id, quote_number, project_name, subtotal, discount,
    transport, installation, tax_rate, tax_amount, total, notes, conditions,
    created_by, quote_type, parent_quote_id
  )
  values (
    p_company_id, p_customer_id, public.next_document_number('quote'), p_project_name,
    v_subtotal, v_discount, v_transport, v_installation, v_tax_rate, v_tax_amount,
    v_total, p_notes, p_conditions, p_created_by, p_quote_type, p_parent_quote_id
  )
  returning * into v_quote;

  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, width, height,
    quantity, unit, unit_price, total, position
  )
  select
    v_quote.id,
    nullif(line.value->>'product_id', '')::uuid,
    line.value->>'category',
    coalesce(line.value->>'product_type', 'autre')::public.product_type,
    line.value->>'description',
    coalesce((line.value->>'width')::numeric, 0),
    coalesce((line.value->>'height')::numeric, 0),
    coalesce((line.value->>'quantity')::numeric, 1),
    coalesce(line.value->>'unit', 'piece')::public.pricing_unit,
    coalesce((line.value->>'unit_price')::numeric, 0),
    public.quote_line_total_from_jsonb(line.value),
    (line.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as line(value, ordinality);

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_quote_with_lines(p_quote_id uuid, p_customer_id uuid, p_project_name text, p_notes text, p_conditions text, p_discount numeric, p_transport numeric, p_installation numeric, p_tax_rate numeric, p_lines jsonb)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric := coalesce(p_tax_rate, 0);
  v_subtotal numeric;
  v_base numeric;
  v_tax_amount numeric;
  v_total numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user' using errcode = '42501';
  end if;

  select * into v_quote
  from public.quotes
  where id = p_quote_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Cannot update a quote that already has an invoice' using errcode = '55000';
  end if;

  if not exists (
    select 1 from public.customers
    where id = p_customer_id
      and company_id = v_company_id
  ) then
    raise exception 'Customer not found for current company' using errcode = '42501';
  end if;

  if v_quote.parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = v_quote.parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company' using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value)
    where line.value ? 'product_id'
      and nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid
          and p.company_id = v_company_id
      )
  ) then
    raise exception 'Product not found for current company' using errcode = '42501';
  end if;

  select coalesce(sum(public.quote_line_total_from_jsonb(line.value)), 0)
    into v_subtotal
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value);

  v_base := v_subtotal - v_discount + v_transport + v_installation;
  v_tax_amount := v_base * (v_tax_rate / 100);
  v_total := v_base + v_tax_amount;

  update public.quotes
  set customer_id = p_customer_id,
      project_name = p_project_name,
      subtotal = v_subtotal,
      discount = v_discount,
      transport = v_transport,
      installation = v_installation,
      tax_rate = v_tax_rate,
      tax_amount = v_tax_amount,
      total = v_total,
      notes = p_notes,
      conditions = p_conditions
  where id = p_quote_id
  returning * into v_quote;

  delete from public.quote_lines where quote_id = p_quote_id;

  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, width, height,
    quantity, unit, unit_price, total, position
  )
  select
    p_quote_id,
    nullif(line.value->>'product_id', '')::uuid,
    line.value->>'category',
    coalesce(line.value->>'product_type', 'autre')::public.product_type,
    line.value->>'description',
    coalesce((line.value->>'width')::numeric, 0),
    coalesce((line.value->>'height')::numeric, 0),
    coalesce((line.value->>'quantity')::numeric, 1),
    coalesce(line.value->>'unit', 'piece')::public.pricing_unit,
    coalesce((line.value->>'unit_price')::numeric, 0),
    public.quote_line_total_from_jsonb(line.value),
    (line.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as line(value, ordinality);

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_quote_status(p_quote_id uuid, p_status text, p_reason text DEFAULT NULL::text)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_old_status public.quote_status;
  v_status public.quote_status;
  v_valid_line_exists boolean;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  v_status := p_status::public.quote_status;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot change status of an archived quote' using errcode = '55000';
  end if;

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
      and cancelled_at is null
  ) then
    raise exception 'Cannot change status of a quote with an active invoice'
      using errcode = '55000';
  end if;

  if not public.validate_quote_status_transition(v_quote.status, v_status) then
    raise exception 'Invalid quote status transition from % to %', v_quote.status, v_status
      using errcode = '55000';
  end if;

  v_old_status := v_quote.status;

  if v_quote.status = 'draft' and v_status = 'sent' then
    select exists (
      select 1
      from public.quote_lines
      where quote_id = p_quote_id
        and quantity > 0
        and unit_price > 0
        and total > 0
    )
    into v_valid_line_exists;

    if v_quote.customer_id is null or coalesce(v_quote.total, 0) <= 0 or not v_valid_line_exists then
      raise exception 'Quote must have a customer, a positive total, and at least one valid line before sending'
        using errcode = '55000';
    end if;
  end if;

  update public.quotes
  set status = v_status
  where id = p_quote_id
  returning * into v_quote;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'quote',
    p_quote_id,
    case
      when v_status = 'sent' then 'quote_sent'
      when v_status = 'accepted' then 'quote_accepted'
      when v_status = 'rejected' then 'quote_rejected'
      else 'status_changed'
    end,
    auth.uid(),
    jsonb_strip_nulls(jsonb_build_object(
      'from_status', v_old_status,
      'status', v_status,
      'reason', nullif(trim(coalesce(p_reason, '')), '')
    ))
  );

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_delivery_note(p_delivery_note_id uuid, p_reason text)
 RETURNS delivery_notes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_note public.delivery_notes;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_note
  from public.delivery_notes
  where id = p_delivery_note_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Delivery note not found'
      using errcode = 'P0002';
  end if;

  if v_note.status = 'cancelled' then
    raise exception 'Delivery note is already cancelled'
      using errcode = '55000';
  end if;

  update public.delivery_notes
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_delivery_note_id
  returning * into v_note;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'delivery_note',
    p_delivery_note_id,
    'delivery_note_cancelled',
    auth.uid(),
    jsonb_build_object('reason', v_note.cancel_reason)
  );

  return v_note;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_delivery_note_from_invoice(p_invoice_id uuid, p_lines jsonb, p_delivery_address text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_invoice public.invoices;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = p_invoice_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Invoice not found'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot create delivery notes for a cancelled invoice'
      using errcode = '55000';
  end if;

  return public.create_delivery_note_from_quote_base(
    v_invoice.quote_id,
    v_invoice.id,
    p_lines,
    p_delivery_address,
    p_notes
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_delivery_note_from_quote(p_quote_id uuid, p_lines jsonb, p_delivery_address text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  return public.create_delivery_note_from_quote_base(
    p_quote_id,
    null,
    p_lines,
    p_delivery_address,
    p_notes
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.mark_delivery_note_delivered(p_delivery_note_id uuid, p_received_by text)
 RETURNS delivery_notes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_note public.delivery_notes;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_note
  from public.delivery_notes
  where id = p_delivery_note_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Delivery note not found'
      using errcode = 'P0002';
  end if;

  if v_note.status <> 'draft' then
    raise exception 'Only draft delivery notes can be marked delivered'
      using errcode = '55000';
  end if;

  update public.delivery_notes
  set status = 'delivered',
      delivered_at = now(),
      delivered_by = auth.uid(),
      received_by = nullif(trim(coalesce(p_received_by, '')), '')
  where id = p_delivery_note_id
  returning * into v_note;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'delivery_note',
    p_delivery_note_id,
    'delivery_note_delivered',
    auth.uid(),
    jsonb_build_object('received_by', v_note.received_by)
  );

  return v_note;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS invoices
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_invoice public.invoices;
  v_payment_count integer;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = p_invoice_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Invoice not found'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    return v_invoice;
  end if;

  select count(*)
    into v_payment_count
  from public.payments
  where invoice_id = p_invoice_id;

  if coalesce(v_invoice.paid, 0) <> 0
     or v_invoice.status <> 'unpaid'::public.invoice_status
     or v_payment_count > 0 then
    raise exception 'Cannot cancel an invoice that is paid, partial, or has payments. Current status: %, paid: %, payment count: %',
      v_invoice.status, v_invoice.paid, v_payment_count
      using errcode = '55000';
  end if;

  update public.invoices
  set cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancellation_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_invoice_id
  returning * into v_invoice;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    reason,
    metadata
  )
  values (
    v_invoice.company_id,
    'invoice',
    v_invoice.id,
    'cancelled',
    auth.uid(),
    nullif(trim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'invoice_number', v_invoice.invoice_number,
      'status', v_invoice.status,
      'total', v_invoice.total,
      'paid', v_invoice.paid
    )
  );

  return v_invoice;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_invoice_from_quote(p_quote_id uuid, p_due_date date)
 RETURNS invoices
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_invoice public.invoices;
  v_paid numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot create an invoice from an archived quote'
      using errcode = '55000';
  end if;

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before creating an invoice. Current status: %',
      v_quote.status
      using errcode = '55000';
  end if;

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
      and cancelled_at is null
  ) then
    raise exception 'An active invoice already exists for this quote'
      using errcode = '55000';
  end if;

  select coalesce(sum(amount), 0)
    into v_paid
  from public.payments
  where quote_id = p_quote_id
    and payment_type = 'deposit'
    and voided_at is null;

  insert into public.invoices (
    company_id,
    quote_id,
    customer_id,
    invoice_number,
    due_date,
    total,
    balance,
    paid,
    status
  )
  values (
    v_quote.company_id,
    v_quote.id,
    v_quote.customer_id,
    public.next_document_number('invoice'),
    p_due_date,
    v_quote.total,
    greatest(v_quote.total - v_paid, 0),
    v_paid,
    case
      when v_paid >= v_quote.total then 'paid'::public.invoice_status
      when v_paid > 0 then 'partial'::public.invoice_status
      when p_due_date is not null and p_due_date < current_date then 'overdue'::public.invoice_status
      else 'unpaid'::public.invoice_status
    end
  )
  returning * into v_invoice;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'invoice',
    v_invoice.id,
    'created_from_quote',
    auth.uid(),
    jsonb_build_object(
      'quote_id', p_quote_id,
      'quote_number', v_quote.quote_number,
      'customer_id', v_quote.customer_id,
      'total', v_invoice.total,
      'deposit_paid', v_paid
    )
  );

  return v_invoice;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_payment(p_invoice_id uuid, p_amount numeric, p_paid_at date, p_method text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_invoice public.invoices;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = p_invoice_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Invoice not found'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot add payment to a cancelled invoice'
      using errcode = '55000';
  end if;

  insert into public.payments (
    company_id,
    customer_id,
    invoice_id,
    quote_id,
    payment_type,
    amount,
    paid_at,
    method,
    notes
  )
  values (
    v_invoice.company_id,
    v_invoice.customer_id,
    p_invoice_id,
    v_invoice.quote_id,
    'invoice_payment',
    p_amount,
    coalesce(p_paid_at, current_date),
    nullif(trim(coalesce(p_method, '')), ''),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_payment;

  return v_payment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_payment(p_payment_id uuid, p_amount numeric, p_paid_at date, p_method text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_payment
  from public.payments
  where id = p_payment_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Payment not found'
      using errcode = 'P0002';
  end if;

  if v_payment.payment_type <> 'invoice_payment' then
    raise exception 'Only invoice payments can be edited here'
      using errcode = '55000';
  end if;

  if v_payment.voided_at is not null then
    raise exception 'Cannot update a voided payment'
      using errcode = '55000';
  end if;

  update public.payments
  set amount = p_amount,
      paid_at = coalesce(p_paid_at, paid_at),
      method = nullif(trim(coalesce(p_method, '')), ''),
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_payment_id
  returning * into v_payment;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'payment',
    p_payment_id,
    'updated',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', v_payment.invoice_id,
      'quote_id', v_payment.quote_id,
      'amount', v_payment.amount,
      'paid_at', v_payment.paid_at,
      'method', v_payment.method
    )
  );

  return v_payment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.void_payment(p_payment_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_payment
  from public.payments
  where id = p_payment_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Payment not found'
      using errcode = 'P0002';
  end if;

  if v_payment.voided_at is not null then
    raise exception 'Payment is already voided'
      using errcode = '55000';
  end if;

  update public.payments
  set voided_at = now(),
      voided_by = auth.uid(),
      void_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_payment_id
  returning * into v_payment;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'payment',
    p_payment_id,
    'payment_voided',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', v_payment.invoice_id,
      'quote_id', v_payment.quote_id,
      'payment_type', v_payment.payment_type,
      'amount', v_payment.amount,
      'reason', nullif(trim(coalesce(p_reason, '')), '')
    )
  );

  return v_payment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.record_quote_deposit(p_quote_id uuid, p_amount numeric, p_paid_at date, p_method text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before recording a deposit'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot record a deposit on an archived quote'
      using errcode = '55000';
  end if;

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
      and cancelled_at is null
  ) then
    raise exception 'Record new payments on the active invoice for this quote'
      using errcode = '55000';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Deposit amount must be positive'
      using errcode = '22023';
  end if;

  insert into public.payments (
    company_id,
    customer_id,
    quote_id,
    invoice_id,
    payment_type,
    amount,
    paid_at,
    method,
    notes
  )
  values (
    v_quote.company_id,
    v_quote.customer_id,
    v_quote.id,
    null,
    'deposit',
    p_amount,
    coalesce(p_paid_at, current_date),
    nullif(trim(coalesce(p_method, '')), ''),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_payment;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'payment',
    v_payment.id,
    'deposit_recorded',
    auth.uid(),
    jsonb_build_object('quote_id', p_quote_id, 'amount', p_amount)
  );

  return v_payment.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_quote_work_status(p_quote_id uuid, p_work_status text, p_planned_installation_date date DEFAULT NULL::date)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_status text := coalesce(nullif(trim(coalesce(p_work_status, '')), ''), 'not_started');
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  if v_status not in (
    'not_started',
    'materials_purchase',
    'in_production',
    'ready',
    'installation_scheduled',
    'completed',
    'cancelled'
  ) then
    raise exception 'Invalid quote work status: %', v_status
      using errcode = '22023';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before updating work status'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot update work status on an archived quote'
      using errcode = '55000';
  end if;

  update public.quotes
  set work_status = v_status,
      planned_installation_date = case
        when v_status in ('completed', 'cancelled') then planned_installation_date
        else p_planned_installation_date
      end
  where id = p_quote_id
  returning * into v_quote;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'quote',
    p_quote_id,
    case
      when v_status = 'completed' then 'work_completed'
      when v_status = 'cancelled' then 'work_cancelled'
      else 'work_status_updated'
    end,
    auth.uid(),
    jsonb_build_object(
      'work_status', v_status,
      'planned_installation_date', p_planned_installation_date
    )
  );

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_invoice_delivery_candidates(p_invoice_id uuid)
 RETURNS TABLE(source_quote_line_id uuid, description text, product_type text, width numeric, height numeric, ordered_quantity numeric, already_delivered_quantity numeric, reserved_quantity numeric, confirmed_delivered_quantity numeric, draft_reserved_quantity numeric, remaining_quantity numeric, remaining_available_quantity numeric, unit text, sort_order integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_invoice public.invoices;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = p_invoice_id
    and company_id = v_company_id;

  if not found then
    raise exception 'Invoice not found'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot create delivery notes for a cancelled invoice'
      using errcode = '55000';
  end if;

  if v_invoice.quote_id is null then
    raise exception 'Invoice is not linked to a quote'
      using errcode = '55000';
  end if;

  return query
  select
    c.source_quote_line_id,
    c.description,
    c.product_type,
    c.width,
    c.height,
    c.ordered_quantity,
    c.already_delivered_quantity,
    c.reserved_quantity,
    c.confirmed_delivered_quantity,
    c.draft_reserved_quantity,
    c.remaining_quantity,
    c.remaining_available_quantity,
    c.unit,
    c.sort_order
  from public.get_quote_delivery_candidates(v_invoice.quote_id) c;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_quote_delivery_candidates(p_quote_id uuid)
 RETURNS TABLE(source_quote_line_id uuid, description text, product_type text, width numeric, height numeric, ordered_quantity numeric, already_delivered_quantity numeric, reserved_quantity numeric, confirmed_delivered_quantity numeric, draft_reserved_quantity numeric, remaining_quantity numeric, remaining_available_quantity numeric, unit text, sort_order integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before creating a delivery note'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot create delivery notes for an archived quote'
      using errcode = '55000';
  end if;

  return query
  select
    ql.id,
    coalesce(nullif(ql.description, ''), ql.product_type::text),
    ql.product_type::text,
    ql.width,
    ql.height,
    ql.quantity,
    coalesce(sum(dnl.quantity) filter (where dn.status = 'delivered'), 0),
    coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0),
    coalesce(sum(dnl.quantity) filter (where dn.status = 'delivered'), 0),
    coalesce(sum(dnl.quantity) filter (where dn.status = 'draft'), 0),
    greatest(ql.quantity - coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0), 0),
    greatest(ql.quantity - coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0), 0),
    ql.unit::text,
    ql.position
  from public.quote_lines ql
  left join public.delivery_note_lines dnl on dnl.source_quote_line_id = ql.id
  left join public.delivery_notes dn on dn.id = dnl.delivery_note_id
  where ql.quote_id = v_quote.id
  group by ql.id, ql.description, ql.product_type, ql.width, ql.height, ql.quantity, ql.unit, ql.position
  order by ql.position;
end;
$function$;

-- The 2-argument overload is ambiguous for PostgREST and can never be called (42725).
drop function if exists public.set_quote_status(uuid, text);
