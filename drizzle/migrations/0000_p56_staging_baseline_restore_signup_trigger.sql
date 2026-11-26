-- P5.6 staging baseline sync: restore the sign-up trigger defined in S1
-- (supabase/migrations/20260617005427_e2f117da-...sql, lines 68-70, verbatim).
-- public.handle_new_user() already exists in staging and matches S1 byte-for-byte; it is not redefined here.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();