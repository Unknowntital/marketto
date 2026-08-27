import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const { setUser } = useAuth();
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const { data } = await api.post("/auth/login", { email, password });
      setUser(data);
      navigate("/dashboard");
    } catch (err) {
      setError(formatApiError(err.response?.data?.detail) || err.message);
    }
  };

  const googleLogin = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div style={{ maxWidth: 400, margin: "40px auto", fontFamily: "Arial, sans-serif" }} data-testid="login-page">
      <h2>Seller Login</h2>
      <form onSubmit={submit}>
        <input data-testid="login-email" type="email" placeholder="Email" value={email}
          onChange={(e) => setEmail(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8 }} required />
        <input data-testid="login-password" type="password" placeholder="Password" value={password}
          onChange={(e) => setPassword(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8 }} required />
        <button data-testid="login-submit" type="submit">Log in</button>
      </form>
      {error && <p data-testid="login-error" style={{ color: "red" }}>{error}</p>}
      <button data-testid="google-login-btn" onClick={googleLogin} style={{ marginTop: 12 }}>
        Continue with Google
      </button>
      <p style={{ marginTop: 12 }}>
        <Link to="/forgot-password" data-testid="forgot-link">Forgot password?</Link> ·{" "}
        <Link to="/register" data-testid="to-register">Register</Link>
      </p>
    </div>
  );
}
