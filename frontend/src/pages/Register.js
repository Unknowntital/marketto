import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import AuthShell, { AuthField, AuthSubmit, AuthAlert } from "@/components/AuthShell";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function Register() {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useDocumentMeta({
    title: "Become a Seller | Marketo",
    description: "Create a free Marketo shop in minutes. 0% commission, payments straight to your own Razorpay account.",
    path: "/register",
  });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { data } = await api.post("/auth/register", form);
      setUser(data);
      navigate("/dashboard");
    } catch (err) {
      setError(formatApiError(err.response?.data?.detail) || err.message);
    } finally {
      setBusy(false);
    }
  };

  const googleLogin = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <AuthShell
      testId="register-page"
      title="Open your shop"
      subtitle="Free to start. No card required. You keep 100% of every sale."
    >
      <form onSubmit={submit} className="space-y-5">
        <AuthField
          label="Name"
          data-testid="register-name"
          autoComplete="name"
          placeholder="Your name or brand"
          value={form.name}
          onChange={upd("name")}
          required
        />
        <AuthField
          label="Email"
          data-testid="register-email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={upd("email")}
          required
        />
        <div className="relative">
          <AuthField
            label="Password"
            data-testid="register-password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            placeholder="At least 6 characters"
            minLength={6}
            value={form.password}
            onChange={upd("password")}
            required
          />
          <button
            type="button"
            data-testid="register-toggle-password"
            aria-label={show ? "Hide password" : "Show password"}
            onClick={() => setShow((s) => !s)}
            className="absolute right-3 top-[34px] p-1 text-[#525252] transition-colors hover:text-[#FF4F00]"
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        {error && <AuthAlert data-testid="register-error">{error}</AuthAlert>}
        <AuthSubmit data-testid="register-submit" type="submit" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </AuthSubmit>
      </form>

      <div className="my-6 flex items-center gap-4">
        <span className="h-px flex-1 bg-[#E5E5E5]" />
        <span className="text-xs font-bold uppercase tracking-widest text-[#525252]">or</span>
        <span className="h-px flex-1 bg-[#E5E5E5]" />
      </div>

      <button
        type="button"
        data-testid="google-register-btn"
        onClick={googleLogin}
        className="flex w-full items-center justify-center gap-3 border-2 border-[#0A0A0A] bg-white px-6 py-3.5 text-sm font-bold transition-transform hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_rgba(10,10,10,1)]"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.2-2.2H12v4.2h6.6c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.8c2.2-2 3.6-5 3.6-8.6z" />
          <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.8c-1 .7-2.4 1.2-4.2 1.2-3.2 0-6-2.1-7-5L1.2 17c2 3.9 6 7 10.8 7z" />
          <path fill="#FBBC05" d="M5 14.5c-.3-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.2 6.6C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4L5 14.5z" />
          <path fill="#EA4335" d="M12 4.7c2.3 0 3.8 1 4.7 1.8l3.4-3.3C18 1.2 15.2 0 12 0 7.2 0 3.2 3.1 1.2 6.6L5 9.5c1-2.9 3.8-4.8 7-4.8z" />
        </svg>
        Sign up with Google
      </button>

      <p className="mt-6 border-t border-[#E5E5E5] pt-5 text-sm text-[#525252]">
        Already a seller?{" "}
        <Link to="/login" data-testid="to-login" className="font-bold text-[#0A0A0A] transition-colors hover:text-[#FF4F00]">
          Log in
        </Link>
      </p>
      <p className="mt-3 text-xs leading-relaxed text-neutral-500">
        By creating an account you agree to our{" "}
        <Link to="/terms" className="underline hover:text-[#FF4F00]">Terms</Link> and{" "}
        <Link to="/privacy" className="underline hover:text-[#FF4F00]">Privacy Policy</Link>.
      </p>
    </AuthShell>
  );
}
