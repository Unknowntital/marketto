import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function Landing() {
  const [slug, setSlug] = useState("demo-store");
  const navigate = useNavigate();

  return (
    <div style={{ maxWidth: 640, margin: "0 auto", padding: 32, fontFamily: "Arial, sans-serif" }} data-testid="landing-page">
      <h1 style={{ fontSize: 40 }}>Marketo</h1>
      <p>Multi-vendor marketplace — each seller gets a shop at <code>/your-store-slug</code>.</p>

      <div style={{ marginTop: 24, display: "flex", gap: 12 }}>
        <Link to="/login" data-testid="nav-login"><button>Seller Login</button></Link>
        <Link to="/register" data-testid="nav-register"><button>Become a Seller</button></Link>
      </div>

      <div style={{ marginTop: 32, borderTop: "1px solid #ddd", paddingTop: 24 }}>
        <h3>Visit a shop</h3>
        <input
          data-testid="visit-slug-input"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          placeholder="store-slug"
        />
        <button data-testid="visit-shop-btn" onClick={() => navigate(`/${slug}`)} style={{ marginLeft: 8 }}>
          Go
        </button>
      </div>
    </div>
  );
}
