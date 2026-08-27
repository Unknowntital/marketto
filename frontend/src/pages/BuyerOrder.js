import { useEffect, useState, useCallback } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";

export default function BuyerOrder() {
  const { orderId } = useParams();
  const [params] = useSearchParams();
  const email = params.get("email") || "";
  const [order, setOrder] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/buyer/orders/${orderId}`, { params: { email } });
      setOrder(data);
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  }, [orderId, email]);
  useEffect(() => { load(); }, [load]);

  const pay = async () => {
    setErr(""); setMsg("");
    try {
      if (order.mockPayment) {
        await api.post(`/orders/${orderId}/simulate-payment`);
        setMsg("Payment simulated (MOCKED).");
        load();
      } else if (order.razorpayOrderId) {
        // Real Razorpay hosted checkout (requires seller's live/test keys)
        const options = {
          key: order.razorpayKeyId,
          amount: Math.round(order.amount * 100),
          currency: "INR",
          order_id: order.razorpayOrderId,
          name: "Marketo",
          handler: () => { setMsg("Payment submitted. Awaiting confirmation."); setTimeout(load, 2000); },
          prefill: { name: order.buyerName, email: order.buyerEmail },
        };
        const rz = new window.Razorpay(options);
        rz.open();
      }
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };

  const dispute = async () => {
    setErr(""); setMsg("");
    try {
      await api.post(`/buyer/orders/${orderId}/dispute`, { reason }, { params: { email } });
      setMsg("Dispute raised.");
      load();
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };

  useEffect(() => {
    if (order && !order.mockPayment && order.status === "placed" && !window.Razorpay) {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      document.body.appendChild(s);
    }
  }, [order]);

  if (err && !order) return <div style={{ padding: 24 }} data-testid="buyer-error">{err}</div>;
  if (!order) return <div style={{ padding: 24 }}>Loading…</div>;

  return (
    <div style={{ maxWidth: 640, margin: "0 auto", padding: 24, fontFamily: "Arial, sans-serif" }} data-testid="buyer-order">
      <h2>Your Order</h2>
      <p>Order: {order.order_id}</p>
      <p>Status: <b data-testid="buyer-status">{order.status}</b></p>
      <ul>{order.items.map((i, idx) => <li key={idx}>{i.title} x{i.quantity} — ₹{i.unitPrice}</li>)}</ul>
      <p>Total: ₹{order.amount}</p>

      {order.status === "placed" && (
        <button data-testid="buyer-pay-btn" onClick={pay}>
          {order.mockPayment ? "Simulate Payment (MOCK)" : "Pay with Razorpay"}
        </button>
      )}

      {order.otp && (
        <div style={{ background: "#efe", padding: 12, marginTop: 12 }} data-testid="buyer-otp-box">
          Your delivery code: <b data-testid="buyer-otp">{order.otp}</b>
          <p style={{ fontSize: 12 }}>Show this to the seller at handover.</p>
        </div>
      )}

      {order.status === "delivered_confirmed" && order.windowExpiresAt && (
        <div style={{ marginTop: 12 }} data-testid="buyer-dispute-section">
          <p>Delivery confirmed. You can raise a dispute until {new Date(order.windowExpiresAt).toLocaleString()}.</p>
          <input data-testid="dispute-reason" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />{" "}
          <button data-testid="dispute-btn" onClick={dispute}>Raise dispute</button>
        </div>
      )}
      {order.status === "completed" && <p data-testid="buyer-completed">Order completed. Acceptance window closed — no refunds.</p>}
      {order.status === "disputed" && <p data-testid="buyer-disputed">Dispute raised: {order.disputeReason}</p>}

      {msg && <p style={{ color: "green" }} data-testid="buyer-msg">{msg}</p>}
      {err && <p style={{ color: "red" }} data-testid="buyer-msg-error">{err}</p>}
    </div>
  );
}
