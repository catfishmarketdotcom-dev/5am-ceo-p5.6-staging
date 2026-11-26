import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { acceptInvitation, selectOrganization } from "@/lib/organizations.functions";
import { pageMeta } from "@/lib/page-meta";

export const Route = createFileRoute("/organization-invite")({
  head: () => pageMeta("Join an organisation — 5AM CEO", "Accept your private 5AM CEO organisation invitation."),
  validateSearch: (search: Record<string, unknown>) => ({ token: typeof search["token"] === "string" ? search["token"] : "" }),
  component: InvitationPage,
});
function InvitationPage() {
  const { token } = Route.useSearch();
  const [signedIn, setSignedIn] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => { supabase.auth.getUser().then(({ data }) => { setSignedIn(Boolean(data.user)); setChecked(true); }); if (token.length === 72) sessionStorage.setItem("organization_invite", token); }, [token]);
  async function accept() { setBusy(true); setError(""); try { const { id } = await acceptInvitation({ data: { token } }); await selectOrganization({ data: { organizationId: id, businessId: null } }); sessionStorage.removeItem("organization_invite"); await navigate({ to: "/dashboard/organization" }); } catch (e) { setError(e instanceof Error ? e.message : "Invitation unavailable"); } finally { setBusy(false); } }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-5 px-6"><Users className="h-8 w-8 text-gold" /><h1 className="font-display text-4xl">Join your organisation</h1>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{token.length !== 72 ? <p className="text-muted-foreground">This invitation link is unavailable.</p> : signedIn ? <Button disabled={busy} onClick={accept}>Accept invitation</Button> : checked ? <Button asChild><Link to="/auth">Sign in to accept</Link></Button> : <p className="text-muted-foreground">Checking your account…</p>}</main>;
}