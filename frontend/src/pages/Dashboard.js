import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

function Section({ title, children }) {
  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 16, marginBottom: 16 }}>
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      {children}
    </div>
  );
}

function StoreSection({ store, onChange }) {
  const [form, setForm] = useState({ name: "", slug: "", acceptanceWindowMinutes: 120 });
  const [err, setErr] = useState("");
  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const create = async () => {
    setErr("");
    try {
      await api.post("/stores", { ...form, acceptanceWindowMinutes: Number(form.acceptanceWindowMinutes) });
      onChange();
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };
  const save = async () => {
    setErr("");
    try {
      await api.put("/stores/me", { name: store.name, acceptanceWindowMinutes: Number(store.acceptanceWindowMinutes) });
      onChange();
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };

  if (!store) {
    return (
      <Section title="Create your store">
        <input data-testid="store-name" placeholder="Store name" value={form.name} onChange={upd("name")} />{" "}
        <input data-testid="store-slug" placeholder="store-slug" value={form.slug} onChange={upd("slug")} />{" "}
        <input data-testid="store-window" type="number" placeholder="Window (min)" value={form.acceptanceWindowMinutes} onChange={upd("acceptanceWindowMinutes")} style={{ width: 120 }} />{" "}
        <button data-testid="store-create-btn" onClick={create}>Create store</button>
        {err && <p style={{ color: "red" }}>{err}</p>}
      </Section>
    );
  }

  return (
    <Section title="Store settings">
      <p>
        Shop URL: <Link to={`/${store.slug}`} data-testid="store-shop-link">/{store.slug}</Link>
        {" "}| Razorpay: <b data-testid="store-razorpay-status">{store.razorpayConnected ? "connected" : "not connected"}</b>
      </p>
      <label>Name: </label>
      <input data-testid="store-name-edit" value={store.name} onChange={(e) => onChange({ ...store, name: e.target.value }, true)} />{" "}
      <label>Acceptance window (min): </label>
      <input data-testid="store-window-edit" type="number" value={store.acceptanceWindowMinutes}
        onChange={(e) => onChange({ ...store, acceptanceWindowMinutes: e.target.value }, true)} style={{ width: 100 }} />{" "}
      <button data-testid="store-save-btn" onClick={save}>Save</button>
      {err && <p style={{ color: "red" }}>{err}</p>}
    </Section>
  );
}

function RazorpaySection({ onChange }) {
  const [rp, setRp] = useState(null);
  const [form, setForm] = useState({ key_id: "", key_secret: "", webhook_secret: "" });
  const [msg, setMsg] = useState("");
  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const load = useCallback(async () => {
    const { data } = await api.get("/seller/razorpay");
    setRp(data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setMsg("");
    try {
      await api.post("/seller/razorpay", form);
      setMsg("Saved securely (secret encrypted).");
      setForm({ key_id: "", key_secret: "", webhook_secret: "" });
      load(); onChange();
    } catch (e) { setMsg(formatApiError(e.response?.data?.detail)); }
  };
  const disconnect = async () => { await api.delete("/seller/razorpay"); load(); onChange(); };

  return (
    <Section title="Payment gateway (Razorpay)">
      <p data-testid="rp-status">
        {rp?.connected ? `Connected (key ••••${rp.key_id_last4})` : "Not connected"}
      </p>
      <input data-testid="rp-key-id" placeholder="Razorpay Key ID" value={form.key_id} onChange={upd("key_id")} />{" "}
      <input data-testid="rp-key-secret" placeholder="Razorpay Key Secret" value={form.key_secret} onChange={upd("key_secret")} />{" "}
      <input data-testid="rp-webhook-secret" placeholder="Webhook secret (optional)" value={form.webhook_secret} onChange={upd("webhook_secret")} />{" "}
      <button data-testid="rp-save-btn" onClick={save}>Connect</button>{" "}
      {rp?.connected && <button data-testid="rp-disconnect-btn" onClick={disconnect}>Disconnect</button>}
      {msg && <p style={{ color: "green" }}>{msg}</p>}
    </Section>
  );
}

function ProductsSection({ hasStore }) {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({ title: "", description: "", price: "", stock: "" });
  const [groups, setGroups] = useState([]);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data } = await api.get("/products");
    setProducts(data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const addGroup = () => setGroups([...groups, { name: "", optionsText: "" }]);
  const updGroup = (i, k) => (e) => {
    const g = [...groups]; g[i][k] = e.target.value; setGroups(g);
  };

  const parseGroups = () =>
    groups.filter((g) => g.name).map((g) => ({
      name: g.name,
      options: g.optionsText.split(",").map((line) => {
        const [label, priceDelta, stock] = line.split("|").map((x) => x.trim());
        return { label, priceDelta: Number(priceDelta || 0), stock: stock ? Number(stock) : null };
      }).filter((o) => o.label),
    }));

  const create = async () => {
    setErr("");
    try {
      await api.post("/products", {
        title: form.title, description: form.description,
        price: Number(form.price), stock: form.stock ? Number(form.stock) : null,
        optionGroups: parseGroups(), active: true,
      });
      setForm({ title: "", description: "", price: "", stock: "" });
      setGroups([]);
      load();
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };
  const del = async (id) => { await api.delete(`/products/${id}`); load(); };

  if (!hasStore) return <Section title="Products"><p>Create a store first.</p></Section>;

  return (
    <Section title="Products">
      <div style={{ marginBottom: 12 }}>
        <input data-testid="product-title" placeholder="Title" value={form.title} onChange={upd("title")} />{" "}
        <input data-testid="product-price" placeholder="Price" type="number" value={form.price} onChange={upd("price")} style={{ width: 90 }} />{" "}
        <input data-testid="product-stock" placeholder="Stock (opt)" type="number" value={form.stock} onChange={upd("stock")} style={{ width: 90 }} />{" "}
        <input data-testid="product-desc" placeholder="Description" value={form.description} onChange={upd("description")} />
        <div style={{ marginTop: 8 }}>
          <button data-testid="add-group-btn" onClick={addGroup}>+ Option group</button>
          {groups.map((g, i) => (
            <div key={i} style={{ marginTop: 4 }}>
              <input data-testid={`group-name-${i}`} placeholder="Group name (e.g. Size)" value={g.name} onChange={updGroup(i, "name")} />{" "}
              <input data-testid={`group-options-${i}`} style={{ width: 320 }}
                placeholder="label|priceDelta|stock, e.g. S|0|10, L|50|8" value={g.optionsText} onChange={updGroup(i, "optionsText")} />
            </div>
          ))}
        </div>
        <button data-testid="product-create-btn" onClick={create} style={{ marginTop: 8 }}>Add product</button>
        {err && <p style={{ color: "red" }}>{err}</p>}
      </div>
      <table data-testid="products-table" style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead><tr><th align="left">Title</th><th>Price</th><th>Options</th><th></th></tr></thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.product_id} data-testid={`product-row-${p.product_id}`}>
              <td>{p.title}</td>
              <td align="center">₹{p.price}</td>
              <td align="center">{(p.optionGroups || []).map((g) => g.name).join(", ") || "—"}</td>
              <td align="center"><button data-testid={`product-del-${p.product_id}`} onClick={() => del(p.product_id)}>Delete</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function OrdersSection() {
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState("");
  const load = useCallback(async () => {
    const { data } = await api.get("/orders", { params: filter ? { status: filter } : {} });
    setOrders(data);
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  return (
    <Section title="Orders">
      <label>Filter: </label>
      <select data-testid="orders-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="">All</option>
        <option value="placed">placed</option>
        <option value="paid">paid</option>
        <option value="shipped">shipped</option>
        <option value="delivered_pending_otp">delivered_pending_otp</option>
        <option value="delivered_confirmed">delivered_confirmed</option>
        <option value="completed">completed</option>
        <option value="disputed">disputed</option>
      </select>
      <table data-testid="orders-table" style={{ borderCollapse: "collapse", width: "100%", marginTop: 12 }}>
        <thead><tr><th align="left">Order</th><th>Buyer</th><th>Amount</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.order_id} data-testid={`order-row-${o.order_id}`}>
              <td>{o.order_id}</td>
              <td align="center">{o.buyerName}</td>
              <td align="center">₹{o.amount}</td>
              <td align="center"><span data-testid={`order-status-${o.order_id}`}>{o.status}</span></td>
              <td align="center"><Link to={`/orders/${o.order_id}`} data-testid={`order-open-${o.order_id}`}>Open</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
      {orders.length === 0 && <p data-testid="orders-empty">No orders yet.</p>}
    </Section>
  );
}

function SubscriptionSection({ user, onChange }) {
  const [sub, setSub] = useState(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const { data } = await api.get("/subscription");
    setSub(data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadScript = () =>
    new Promise((res) => {
      if (window.Razorpay) return res(true);
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => res(true);
      s.onerror = () => res(false);
      document.body.appendChild(s);
    });

  const subscribe = async (interval) => {
    setMsg("");
    try {
      const { data } = await api.post("/subscription/create", { interval });
      const ok = await loadScript();
      if (!ok) { setMsg("Could not load Razorpay checkout."); return; }
      const base = { key: data.keyId, name: "Marketo", description: `${data.tier} (${interval})`,
        prefill: { email: user.email, name: user.name } };
      let options;
      if (data.mode === "subscription") {
        options = { ...base, subscription_id: data.subscriptionId,
          handler: () => { setMsg("Subscription authorized — activating shortly."); setTimeout(() => { load(); onChange(); }, 3000); } };
      } else {
        options = { ...base, order_id: data.orderId, amount: data.amount * 100, currency: data.currency,
          handler: async (res) => {
            try {
              await api.post("/subscription/verify-payment", {
                razorpay_order_id: res.razorpay_order_id,
                razorpay_payment_id: res.razorpay_payment_id,
                razorpay_signature: res.razorpay_signature,
              });
              setMsg(`${data.tier} is now active!`);
              load(); onChange();
            } catch (e) { setMsg(formatApiError(e.response?.data?.detail)); }
          } };
      }
      const rz = new window.Razorpay(options);
      rz.open();
    } catch (e) { setMsg(formatApiError(e.response?.data?.detail)); }
  };

  const simulate = async (status) => {
    await api.post("/subscription/simulate", { status });
    setMsg(`(test) subscription set to ${status}`);
    load(); onChange();
  };

  return (
    <Section title="Subscription">
      <p>Current: <b data-testid="sub-status">{sub?.subscriptionStatus || user.subscriptionStatus}</b></p>
      <p><b>{sub?.premiumTier}</b>: ₹{sub?.plans?.monthly}/month or ₹{sub?.plans?.yearly}/year · Free tier: <b>{sub?.freeTier}</b></p>
      {sub?.billingConfigured ? (
        <div>
          <button data-testid="sub-monthly-btn" onClick={() => subscribe("monthly")}>Subscribe ₹{sub?.plans?.monthly}/mo</button>{" "}
          <button data-testid="sub-yearly-btn" onClick={() => subscribe("yearly")}>Subscribe ₹{sub?.plans?.yearly}/yr</button>
        </div>
      ) : (
        <p style={{ color: "#b60" }} data-testid="billing-not-configured">Live billing not configured yet (platform Razorpay keys pending).</p>
      )}
      <div style={{ marginTop: 8, fontSize: 12, color: "#888" }}>
        Testing helpers:{" "}
        <button data-testid="sub-activate-btn" onClick={() => simulate("active")}>simulate active</button>{" "}
        <button data-testid="sub-cancel-btn" onClick={() => simulate("inactive")}>simulate inactive</button>
      </div>
      {msg && <p style={{ color: "green" }}>{msg}</p>}
    </Section>
  );
}

export default function Dashboard() {
  const { user, logout, checkAuth } = useAuth();
  const [store, setStore] = useState(null);
  const navigate = useNavigate();

  const loadStore = useCallback(async (updated, localOnly) => {
    if (localOnly) { setStore(updated); return; }
    const { data } = await api.get("/stores/me");
    setStore(data);
  }, []);
  useEffect(() => { loadStore(); }, [loadStore]);

  if (!user) return null;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: 24, fontFamily: "Arial, sans-serif" }} data-testid="dashboard">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2>Seller Dashboard</h2>
        <div>
          <span data-testid="dashboard-user">{user.email}</span>{" "}
          <button data-testid="logout-btn" onClick={async () => { await logout(); navigate("/login"); }}>Logout</button>
        </div>
      </div>
      <StoreSection store={store} onChange={loadStore} />
      <RazorpaySection onChange={loadStore} />
      <ProductsSection hasStore={!!store} />
      <OrdersSection />
      <SubscriptionSection user={user} onChange={checkAuth} />
    </div>
  );
}
