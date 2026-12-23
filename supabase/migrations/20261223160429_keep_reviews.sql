-- Omdömen ska finnas kvar hos den som fått dem, även när den andra raderar sitt konto.
alter table public.reviews alter column interest_id drop not null;
alter table public.reviews drop constraint reviews_interest_id_fkey,
  add constraint reviews_interest_id_fkey foreign key (interest_id) references public.interests (id) on delete set null;