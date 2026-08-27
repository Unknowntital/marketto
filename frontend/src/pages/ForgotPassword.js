import { useState } from "react";
import { Link } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const { data } = await api.post("/auth/forgot-password", { email });
      setMsg(data.message || "If that email exists, a reset link was sent.");
    } catch (err) {
      setError(formatApiError(err.response?.data?.detail) || err.message);
    }
  };

  return (
    <div style={{ maxWidth: 400, margin: "40px auto", fontFamily: "Arial, sans-serif" }} data-testid="forgot-page">
      <h2>Forgot Password</h2>
      <form onSubmit={submit}>
        <input data-testid="forgot-email" type="email" placeholder="Email" value={email}
          onChange={(e) => setEmail(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8 }} required />
        <button data-testid="forgot-submit" type="submit">Send reset link</button>
      </form>
      {msg && <p data-testid="forgot-msg" style={{ color: "green" }}>{msg}</p>}
      {error && <p style={{ color: "red" }}>{error}</p>}
      <p style={{ marginTop: 12 }}><Link to="/login">Back to login</Link></p>
    </div>
  );
}
