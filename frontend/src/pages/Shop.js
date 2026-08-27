import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";

export default function Shop() {
  const { storeSlug } = useParams();
  const navigate = useNavigate();
  const [shop, setShop] = useState(null);
  const [err, setErr] = useState("");
  const [selections, setSelections] = useState({});
  const [cart, setCart] = useState([]);
  const [buyer, setBuyer] = useState({ buyerName: "", buyerEmail: "" });

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/shop/${storeSlug}`);
      setShop(data);
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  }, [storeSlug]);
  useEffect(() => { load(); }, [load]);

  const pickOption = (pid, group, label) =>
    setSelections({ ...selections, [pid]: { ...(selections[pid] || {}), [group]: label } });

  const addToCart = (p) => {
    const sel = selections[p.product_id] || {};
    for (const g of p.optionGroups || []) {
      if (!sel[g.name]) { alert(`Pick ${g.name}`); return; }
      const opt = g.options.find((o) => o.label === sel[g.name]);
      if (opt && opt.stock === 0) { alert(`${g.name} ${opt.label} is out of stock`); return; }
    }
    setCart([...cart, { productId: p.product_id, title: p.title, quantity: 1, optionSelections: sel }]);
  };

  const isSoldOut = (p) => {
    if (p.stock === 0) return true;
    if ((p.optionGroups || []).length && p.optionGroups.every((g) => g.options.every((o) => o.stock === 0)))
      return true;
    return false;
  };

  const checkout = async () => {
    setErr("");
    try {
      const { data } = await api.post("/orders", {
        storeSlug, buyerName: buyer.buyerName, buyerEmail: buyer.buyerEmail, items: cart,
      });
      navigate(`/order/${data.orderId}?email=${encodeURIComponent(buyer.buyerEmail)}`);
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };

  if (err && !shop) return <div style={{ padding: 24 }} data-testid="shop-error">{err}</div>;
  if (!shop) return <div style={{ padding: 24 }}>Loading…</div>;

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: 24, fontFamily: "Arial, sans-serif" }} data-testid="shop-page">
      <h1 data-testid="shop-name">{shop.store.name}</h1>
      {shop.showAds && (
        <div data-testid="ad-slot" style={{ background: "#ffe", border: "1px dashed #cc0", padding: 12, margin: "12px 0" }}>
          [ Ad slot — upgrade to {"Marketo Pro"} to remove ads ]
        </div>
      )}
      <div style={{ display: "grid", gap: 12 }}>
        {shop.products.map((p) => (
          <div key={p.product_id} style={{ border: "1px solid #ddd", padding: 12, borderRadius: 8 }} data-testid={`shop-product-${p.product_id}`}>
            <b>{p.title}</b> — ₹{p.price}
            {p.stock != null && p.optionGroups.length === 0 && (
              <span data-testid={`stock-${p.product_id}`} style={{ marginLeft: 8, color: p.stock === 0 ? "#c00" : "#0a0" }}>
                {p.stock === 0 ? "Out of stock" : `${p.stock} in stock`}
              </span>
            )}
            <p style={{ color: "#666", margin: "4px 0" }}>{p.description}</p>
            {(p.optionGroups || []).map((g) => (
              <div key={g.name}>
                <label>{g.name}: </label>
                <select data-testid={`option-${p.product_id}-${g.name}`}
                  value={(selections[p.product_id] || {})[g.name] || ""}
                  onChange={(e) => pickOption(p.product_id, g.name, e.target.value)}>
                  <option value="">Select</option>
                  {g.options.map((o) => (
                    <option key={o.label} value={o.label} disabled={o.stock === 0}>
                      {o.label}{o.priceDelta ? ` (+₹${o.priceDelta})` : ""}{o.stock === 0 ? " — sold out" : o.stock != null ? ` (${o.stock} left)` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <button data-testid={`add-cart-${p.product_id}`} onClick={() => addToCart(p)} disabled={isSoldOut(p)} style={{ marginTop: 6 }}>
              {isSoldOut(p) ? "Sold out" : "Add to cart"}
            </button>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 24, borderTop: "1px solid #ddd", paddingTop: 16 }}>
        <h3>Cart ({cart.length})</h3>
        <ul data-testid="cart-list">
          {cart.map((c, i) => (
            <li key={i}>{c.title} {Object.keys(c.optionSelections).length ? `(${Object.values(c.optionSelections).join(", ")})` : ""}</li>
          ))}
        </ul>
        {cart.length > 0 && (
          <div>
            <input data-testid="buyer-name" placeholder="Your name" value={buyer.buyerName}
              onChange={(e) => setBuyer({ ...buyer, buyerName: e.target.value })} />{" "}
            <input data-testid="buyer-email" placeholder="Your email" value={buyer.buyerEmail}
              onChange={(e) => setBuyer({ ...buyer, buyerEmail: e.target.value })} />{" "}
            <button data-testid="checkout-btn" onClick={checkout}>Place order</button>
          </div>
        )}
        {err && <p style={{ color: "red" }} data-testid="checkout-error">{err}</p>}
      </div>
    </div>
  );
}
