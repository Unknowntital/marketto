import { useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/auth/reset-password", { token, password });
      setMsg("Password reset. Redirecting to login…");
      setTimeout(() => navigate("/login"), 1200);
    } catch (err) {
      setError(formatApiError(err.response?.data?.detail) || err.message);
    }
  };

  return (
    <div style={{ maxWidth: 400, margin: "40px auto", fontFamily: "Arial, sans-serif" }} data-testid="reset-page">
      <h2>Reset Password</h2>
      {!token && <p style={{ color: "red" }}>Missing token. Use the link from your email.</p>}
      <form onSubmit={submit}>
        <input data-testid="reset-password" type="password" placeholder="New password (min 6)" value={password}
          onChange={(e) => setPassword(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8 }} required />
        <button data-testid="reset-submit" type="submit">Set new password</button>
      </form>
      {msg && <p data-testid="reset-msg" style={{ color: "green" }}>{msg}</p>}
      {error && <p data-testid="reset-error" style={{ color: "red" }}>{error}</p>}
      <p style={{ marginTop: 12 }}><Link to="/login">Back to login</Link></p>
    </div>
  );
}
