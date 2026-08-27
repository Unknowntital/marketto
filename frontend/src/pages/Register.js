import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function Register() {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const { data } = await api.post("/auth/register", form);
      setUser(data);
      navigate("/dashboard");
    } catch (err) {
      setError(formatApiError(err.response?.data?.detail) || err.message);
    }
  };

  return (
    <div style={{ maxWidth: 400, margin: "40px auto", fontFamily: "Arial, sans-serif" }} data-testid="register-page">
      <h2>Become a Seller</h2>
      <form onSubmit={submit}>
        <input data-testid="register-name" placeholder="Name" value={form.name} onChange={upd("name")}
          style={{ display: "block", width: "100%", marginBottom: 8 }} required />
        <input data-testid="register-email" type="email" placeholder="Email" value={form.email} onChange={upd("email")}
          style={{ display: "block", width: "100%", marginBottom: 8 }} required />
        <input data-testid="register-password" type="password" placeholder="Password (min 6)" value={form.password}
          onChange={upd("password")} style={{ display: "block", width: "100%", marginBottom: 8 }} required />
        <button data-testid="register-submit" type="submit">Create account</button>
      </form>
      {error && <p data-testid="register-error" style={{ color: "red" }}>{error}</p>}
      <p style={{ marginTop: 12 }}><Link to="/login" data-testid="to-login">Already a seller? Log in</Link></p>
    </div>
  );
}
