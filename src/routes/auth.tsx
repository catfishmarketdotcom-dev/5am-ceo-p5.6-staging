import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { ArrowRight, Loader2, Sunrise } from "lucide-react";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { property: "og:title", content: "Sign in — 5AM CEO" },
      { property: "og:description", content: "Sign in to your 5AM CEO command center." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sign in — 5AM CEO" },
      { name: "description", content: "Sign in to your 5AM CEO command center." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"sign_in" | "sign_up">("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function goToDestination() {
    const token = sessionStorage.getItem("organization_invite");
    if (token?.length === 72) navigate({ to: "/organization-invite", search: { token } });
    else navigate({ to: "/dashboard" });
  }
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled && data.user) goToDestination();
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "sign_up") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + "/dashboard",
            data: { full_name: fullName },
          },
        });
        if (error) throw error;
        goToDestination();
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        goToDestination();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    setLoading(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + "/auth",
    });
    if (result.error) {
      setError(result.error.message);
      setLoading(false);
      return;
    }
    if (result.redirected) return;
    goToDestination();
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden flex-col justify-between bg-gradient-midnight p-12 md:flex">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-sm bg-gold font-mono text-xs font-bold tracking-tight text-gold-foreground">
            5A
          </span>
          <span className="font-display text-lg tracking-tight">5AM&nbsp;CEO</span>
        </Link>
        <div>
          <Sunrise className="mb-6 h-8 w-8 text-gold" strokeWidth={1.5} />
          <h2 className="font-display text-4xl leading-tight">
            Your boardroom <span className="italic text-gold">never sleeps.</span>
          </h2>
          <p className="mt-4 max-w-md text-muted-foreground">
            Seven AI executives meet through the night and hand you one decisive brief at 5 AM.
          </p>
        </div>
        <p className="text-xs uppercase tracking-wider text-muted-foreground">
          © {new Date().getFullYear()} 5AM CEO
        </p>
      </div>

      <div className="flex flex-col justify-center bg-background p-8 md:p-16">
        <div className="mx-auto w-full max-w-sm">
          <p className="text-xs uppercase tracking-[0.2em] text-gold">
            {mode === "sign_up" ? "Create your account" : "Welcome back"}
          </p>
          <h1 className="mt-2 font-display text-3xl tracking-tight">
            {mode === "sign_up" ? "Hire your AI executive team" : "Sign in"}
          </h1>

          <button
            onClick={handleGoogle}
            disabled={loading}
            className="mt-8 flex w-full items-center justify-center gap-3 rounded-sm border border-border bg-surface px-4 py-2.5 text-sm font-medium transition hover:bg-surface-elevated disabled:opacity-60"
          >
            <GoogleIcon /> Continue with Google
          </button>

          <div className="my-6 flex items-center gap-4 text-xs uppercase tracking-wider text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or email
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={handleEmail} className="space-y-3">
            {mode === "sign_up" && (
              <input
                type="text"
                required
                placeholder="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-sm border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-gold/60"
              />
            )}
            <input
              type="email"
              required
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-sm border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-gold/60"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-sm border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-gold/60"
            />
            {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-sm bg-gold px-4 py-2.5 text-sm font-medium text-gold-foreground shadow-gold-glow transition hover:opacity-90 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  {mode === "sign_up" ? "Create account" : "Sign in"}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "sign_up" ? "Already have an account?" : "New to 5AM CEO?"}{" "}
            <button
              onClick={() => setMode(mode === "sign_up" ? "sign_in" : "sign_up")}
              className="text-gold transition hover:underline"
            >
              {mode === "sign_up" ? "Sign in" : "Create account"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M22.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.74h3.57c2.08-1.92 3.22-4.74 3.22-8.08z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.74c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.28-1.93-6.15-4.52H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.85 14.15c-.22-.66-.34-1.36-.34-2.07s.12-1.41.34-2.07V7.17H2.18A10.97 10.97 0 0 0 1 12.08c0 1.78.42 3.46 1.18 4.91l3.67-2.84z" />
      <path fill="#EA4335" d="M12 5.46c1.62 0 3.07.56 4.21 1.65l3.16-3.16C17.45 2.16 14.96 1.16 12 1.16 7.7 1.16 3.99 3.63 2.18 7.17l3.67 2.84c.87-2.59 3.29-4.55 6.15-4.55z" />
    </svg>
  );
}
