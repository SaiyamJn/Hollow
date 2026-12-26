import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { adminLogin } from "../lib/api";
import { useAdminStore } from "../stores/admin";
import { AuthLayout } from "../components/AuthLayout";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

export default function AdminLogin() {
  const navigate = useNavigate();
  const token = useAdminStore((s) => s.token);
  const setAdmin = useAdminStore((s) => s.setAdmin);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token) return <Navigate to="/admin" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { token: next, email: adminEmail } = await adminLogin(email, password);
      setAdmin(next, adminEmail);
      navigate("/admin", { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.error ?? "Login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Admin"
      subtitle={
        <>
          Sign in with the credentials from your server <code className="text-accent">.env</code>.
        </>
      }
      onSubmit={onSubmit}
    >
        <Input
          type="email"
          placeholder="Admin email"
          aria-label="Admin email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="username"
        />
        <Input
          type="password"
          placeholder="Admin password"
          aria-label="Admin password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" variant="accent" className="w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <p className="text-sm pt-2 text-secondary">
          <Link to="/login" className="text-accent hover:underline">
            Back to user login
          </Link>
        </p>
    </AuthLayout>
  );
}
