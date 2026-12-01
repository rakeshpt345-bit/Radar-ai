"use client";

import { useState, type FormEvent } from "react";
import { loginUser, registerUser, type AuthUser } from "@/lib/api";

export function AuthCard({
  onAuthenticated,
  initialMode = "login",
}: {
  onAuthenticated: (user: AuthUser) => void;
  initialMode?: "login" | "register";
}) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response =
        mode === "register"
          ? await registerUser({
              email: email.trim(),
              password,
              name: name.trim(),
            })
          : await loginUser({
              email: email.trim(),
              password,
            });
      onAuthenticated(response.user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication failed."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
      <section className="w-full max-w-md rounded-[28px] border border-[#08482D]/12 bg-white p-6 shadow-xs sm:p-8">
        <span className="inline-flex items-center rounded-full bg-[#DAE7C7] px-3.5 py-1 text-xs font-semibold text-[#08482D]">
          RADAR AI · Workspace Access
        </span>
        <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-[#101410]">
          {mode === "login" ? "Sign in to RADAR AI" : "Create your account"}
        </h2>
        <p className="mt-1 text-sm text-[#5E5E61]">
          Your market research investigations and AI reports are private to your
          account.
        </p>

        <div className="mt-5 grid grid-cols-2 rounded-full bg-[#F5F8EF] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-full py-2 transition ${
              mode === "login"
                ? "bg-[#08482D] text-white shadow-xs"
                : "text-[#5E5E61] hover:text-[#101410]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`rounded-full py-2 transition ${
              mode === "register"
                ? "bg-[#08482D] text-white shadow-xs"
                : "text-[#5E5E61] hover:text-[#101410]"
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-semibold uppercase tracking-wide text-[#5E5E61]"
              >
                Name (Optional)
              </label>
              <input
                id="auth-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="mt-1.5 w-full rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3 text-sm text-[#101410] focus:border-[#08482D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08482D]/15"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-semibold uppercase tracking-wide text-[#5E5E61]"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3 text-sm text-[#101410] focus:border-[#08482D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08482D]/15"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold uppercase tracking-wide text-[#5E5E61]"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === "register" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === "register" ? "At least 8 characters" : "Enter password"
              }
              className="mt-1.5 w-full rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3 text-sm text-[#101410] focus:border-[#08482D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08482D]/15"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          <div className="rounded-full border-[1.5px] border-dashed border-[#08482D]/40 p-1.5">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-[#08482D] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#063A24] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Please wait..."
                : mode === "login"
                ? "Sign In"
                : "Create Account"}
            </button>
          </div>
        </form>

        {mode === "login" && (
          <div className="mt-5 rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/80 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#08482D]">Demo Login</span>
              <button
                type="button"
                onClick={() => {
                  setEmail("demo@radarai.com");
                  setPassword("RadarDemo@2026");
                  setError(null);
                }}
                className="rounded-full bg-[#DAE7C7] px-3 py-1 text-[11px] font-semibold text-[#08482D] transition hover:bg-[#CBE0AF]"
              >
                Fill Demo Credentials
              </button>
            </div>
            <p className="mt-1.5 text-[#5E5E61]">
              Email: <code className="font-semibold text-[#101410]">demo@radarai.com</code>
              <br />
              Password: <code className="font-semibold text-[#101410]">RadarDemo@2026</code>
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
