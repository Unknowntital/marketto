import { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";

function Countdown({ expires }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = new Date(expires).getTime() - now;
  if (ms <= 0) return <b data-testid="window-closed">Window closed</b>;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return <b data-testid="window-countdown">{m}m {s}s remaining</b>;
}

export default function OrderDetail() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/orders/${orderId}`);
      setOrder(data);
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  }, [orderId]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn) => {
    setErr(""); setMsg("");
    try { await fn(); load(); }
    catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };

  if (err && !order) return <div style={{ padding: 24 }} data-testid="order-error">{err}</div>;
  if (!order) return <div style={{ padding: 24 }}>Loading…</div>;

  return (
    <div style={{ maxWidth: 700, margin: "0 auto", padding: 24, fontFamily: "Arial, sans-serif" }} data-testid="order-detail">
      <p><Link to="/dashboard">← Back</Link></p>
      <h2>Order {order.order_id}</h2>
      <p>Status: <b data-testid="detail-status">{order.status}</b></p>
      <p>Buyer: {order.buyerName} ({order.buyerEmail})</p>
      <ul>
        {order.items.map((i, idx) => (
          <li key={idx}>{i.title} x{i.quantity} — ₹{i.unitPrice}{" "}
            {Object.keys(i.optionSelections || {}).length ? `(${Object.entries(i.optionSelections).map(([k, v]) => `${k}:${v}`).join(", ")})` : ""}</li>
        ))}
      </ul>
      <p>Total: ₹{order.amount} · Acceptance window: {order.acceptanceWindowMinutes} min</p>

      {order.status === "paid" && (
        <button data-testid="ship-btn" onClick={() => act(() => api.post(`/orders/${order.order_id}/ship`))}>
          Mark shipped (issues OTP to buyer)
        </button>
      )}
      {order.status === "shipped" && (
        <button data-testid="out-for-delivery-btn" onClick={() => act(() => api.post(`/orders/${order.order_id}/out-for-delivery`))}>
          Out for delivery
        </button>
      )}
      {(order.status === "shipped" || order.status === "delivered_pending_otp") && (
        <div style={{ marginTop: 12 }}>
          <input data-testid="otp-input" placeholder="Enter buyer OTP" value={otp} onChange={(e) => setOtp(e.target.value)} />{" "}
          <button data-testid="confirm-delivery-btn"
            onClick={() => act(async () => { await api.post(`/orders/${order.order_id}/confirm-delivery`, { otp }); setMsg("Delivery confirmed"); })}>
            Confirm delivery
          </button>
          {order.otpLocked && <p style={{ color: "red" }} data-testid="otp-locked">OTP locked (too many attempts)</p>}
          <p style={{ fontSize: 12, color: "#666" }}>Attempts: {order.otpAttempts}/5</p>
        </div>
      )}
      {order.status === "delivered_confirmed" && order.windowExpiresAt && (
        <p data-testid="acceptance-window">Acceptance window: <Countdown expires={order.windowExpiresAt} /></p>
      )}
      {order.disputeRaised && (
        <div style={{ background: "#fee", padding: 12, marginTop: 12 }} data-testid="dispute-box">
          <b>Dispute raised:</b> {order.disputeReason}
        </div>
      )}
      {msg && <p style={{ color: "green" }}>{msg}</p>}
      {err && <p style={{ color: "red" }} data-testid="detail-error">{err}</p>}
    </div>
  );
}
