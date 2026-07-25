"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CircleUserRound,
  LogOut,
  ShieldCheck,
  KeyRound,
  UserPlus,
  RotateCcw,
  Trash2,
  Ban,
  CheckCircle2,
  CreditCard,
} from "lucide-react";
import PageContainer from "@/components/layout/PageContainer";
import Header from "@/components/layout/Header";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { usersApi, type ManagedUser } from "@/services/users.api";
import { ApiError } from "@/lib/api/client";

export default function UsersView() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isAdmin = user?.role === "ADMIN";

  return (
    <PageContainer>
      <Header title="Account" subtitle="Your RadScribe identity, security, and team." />

      <div className="rounded-2xl p-6" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}>
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
            <CircleUserRound size={28} />
          </span>
          <div>
            <div className="text-[16px] font-semibold" style={{ color: "var(--text)" }}>{user?.name || "Radiologist"}</div>
            <div className="text-[13px]" style={{ color: "var(--text-muted)" }}>{user?.email}</div>
          </div>
          <button
            onClick={() => void logout()}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium transition hover:bg-[var(--hover)]"
            style={{ color: "var(--abnormal)" }}
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Info icon={ShieldCheck} label="Role" value={user?.role || "RADIOLOGIST"} />
          <Info icon={KeyRound} label="Access" value={isAdmin ? "Full (manage users)" : "Reporting"} />
          <Info icon={ShieldCheck} label="Session" value="Server-validated" />
        </div>
      </div>

      <ChangePasswordCard />

      {isAdmin && (
        <Link href="/admin/billing" className="flex items-center gap-3 rounded-2xl p-5" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)", color: "var(--text)" }}>
          <CreditCard size={20} style={{ color: "var(--accent)" }} />
          <span><span className="block text-[14px] font-semibold">Billing administration</span><span className="block text-[12px]" style={{ color: "var(--text-muted)" }}>Manage plans, report limits, credits, and usage events.</span></span>
        </Link>
      )}

      {isAdmin && <TeamCard selfId={user?.id} />}
    </PageContainer>
  );
}

// ---- self-service password change --------------------------------------------

function ChangePasswordCard() {
  const changePassword = useAuthStore((s) => s.changePassword);
  const notify = useUiStore((s) => s.notify);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      notify("Password changed — other devices were signed out");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Password change failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className="mt-4 rounded-2xl p-5"
      style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}
    >
      <h3 className="text-[14px] font-semibold" style={{ color: "var(--text)" }}>Change password</h3>
      <p className="mt-0.5 text-[12px]" style={{ color: "var(--text-muted)" }}>
        At least 10 characters with a letter and a digit. Changing it signs out all other devices.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Field label="Current password">
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputCls} style={inputStyle} />
        </Field>
        <Field label="New password">
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} style={inputStyle} />
        </Field>
        <button
          type="submit"
          disabled={busy || !current || !next}
          className="h-10 rounded-xl px-4 text-[13px] font-semibold text-white transition disabled:opacity-60"
          style={{ background: "var(--accent)" }}
        >
          {busy ? "Saving…" : "Update"}
        </button>
      </div>
      {error && (
        <div className="mt-3 rounded-lg px-3 py-2 text-[12px]" style={{ background: "var(--abnormal-soft)", color: "var(--abnormal)" }}>
          {error}
        </div>
      )}
    </form>
  );
}

// ---- admin: team management ---------------------------------------------------

function TeamCard({ selfId }: { selfId?: string }) {
  const notify = useUiStore((s) => s.notify);
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setUsers(await usersApi.list());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load users (backend offline?)");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      notify(ok);
      await refresh();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Action failed");
    }
  };

  return (
    <div className="mt-4 rounded-2xl p-5" style={{ background: "var(--panel)", boxShadow: "var(--shadow-card)" }}>
      <div className="flex items-center">
        <div>
          <h3 className="text-[14px] font-semibold" style={{ color: "var(--text)" }}>Team</h3>
          <p className="mt-0.5 text-[12px]" style={{ color: "var(--text-muted)" }}>
            Radiologist accounts. New users must change their temporary password on first login.
          </p>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium text-white"
          style={{ background: "var(--accent)" }}
        >
          <UserPlus size={15} /> Add user
        </button>
      </div>

      {showCreate && (
        <CreateUserForm
          onDone={() => {
            setShowCreate(false);
            void refresh();
          }}
        />
      )}

      {error && (
        <div className="mt-3 rounded-lg px-3 py-2 text-[12px]" style={{ background: "var(--abnormal-soft)", color: "var(--abnormal)" }}>
          {error}
        </div>
      )}

      <div className="mt-4 space-y-2">
        {users?.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: "var(--canvas)" }}>
            <CircleUserRound size={18} style={{ color: "var(--text-muted)" }} />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-medium" style={{ color: "var(--text)" }}>
                {u.name || u.email}
                {u.id === selfId && <span className="ml-1.5 text-[11px]" style={{ color: "var(--text-subtle)" }}>(you)</span>}
              </div>
              <div className="truncate text-[11px]" style={{ color: "var(--text-muted)" }}>{u.email}</div>
            </div>
            <span className="rounded-md px-1.5 py-0.5 text-[10px] font-bold" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
              {u.role}
            </span>
            {!u.active && (
              <span className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: "var(--abnormal-soft)", color: "var(--abnormal)" }}>
                Deactivated
              </span>
            )}
            {u.mustChangePassword && (
              <span className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: "var(--canvas)", color: "var(--text-subtle)", border: "1px solid var(--ring)" }}>
                Pending first login
              </span>
            )}

            {u.id !== selfId && (
              <div className="ml-auto flex items-center gap-1">
                <IconBtn
                  title={u.active ? "Deactivate" : "Reactivate"}
                  onClick={() =>
                    act(() => usersApi.update(u.id, { active: !u.active }), u.active ? "User deactivated" : "User reactivated")
                  }
                >
                  {u.active ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                </IconBtn>
                <IconBtn
                  title="Reset password"
                  onClick={() => {
                    const pw = window.prompt(`Temporary password for ${u.email} (min 10 chars, letter + digit):`);
                    if (pw) void act(() => usersApi.update(u.id, { password: pw }), "Password reset — user must change it on next login");
                  }}
                >
                  <RotateCcw size={14} />
                </IconBtn>
                <IconBtn
                  title="Delete"
                  danger
                  onClick={() => {
                    if (window.confirm(`Delete ${u.email}? Their reports and templates are removed.`))
                      void act(() => usersApi.remove(u.id), "User deleted");
                  }}
                >
                  <Trash2 size={14} />
                </IconBtn>
              </div>
            )}
          </div>
        ))}
        {users && users.length === 0 && (
          <p className="text-[12px]" style={{ color: "var(--text-subtle)" }}>No users yet.</p>
        )}
      </div>
    </div>
  );
}

function CreateUserForm({ onDone }: { onDone: () => void }) {
  const notify = useUiStore((s) => s.notify);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"RADIOLOGIST" | "ADMIN">("RADIOLOGIST");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await usersApi.create({ email, name, role, password });
      notify(`Created ${email}`);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create user");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="mt-4 rounded-xl p-4" style={{ background: "var(--canvas)" }}>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Email">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} style={{ ...inputStyle, background: "var(--panel)" }} />
        </Field>
        <Field label="Name">
          <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} style={{ ...inputStyle, background: "var(--panel)" }} />
        </Field>
        <Field label="Role">
          <select value={role} onChange={(e) => setRole(e.target.value as "RADIOLOGIST" | "ADMIN")} className={inputCls} style={{ ...inputStyle, background: "var(--panel)" }}>
            <option value="RADIOLOGIST">Radiologist</option>
            <option value="ADMIN">Admin</option>
          </select>
        </Field>
        <Field label="Temporary password">
          <input type="text" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} style={{ ...inputStyle, background: "var(--panel)" }} />
        </Field>
        <button
          type="submit"
          disabled={busy}
          className="h-10 rounded-xl px-4 text-[13px] font-semibold text-white transition disabled:opacity-60"
          style={{ background: "var(--accent)" }}
        >
          {busy ? "Creating…" : "Create"}
        </button>
      </div>
      {error && (
        <div className="mt-3 rounded-lg px-3 py-2 text-[12px]" style={{ background: "var(--abnormal-soft)", color: "var(--abnormal)" }}>
          {error}
        </div>
      )}
    </form>
  );
}

// ---- shared bits ---------------------------------------------------------------

const inputCls = "h-10 min-w-[180px] rounded-xl px-3 text-[13px] outline-none";
const inputStyle = { background: "var(--canvas)", color: "var(--text)" } as const;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>{label}</span>
      {children}
    </label>
  );
}

function IconBtn({
  title,
  onClick,
  danger,
  children,
}: {
  title: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-lg transition hover:bg-[var(--hover)]"
      style={{ color: danger ? "var(--abnormal)" : "var(--text-muted)" }}
    >
      {children}
    </button>
  );
}

function Info({ icon: Icon, label, value }: { icon: typeof ShieldCheck; label: string; value: string }) {
  return (
    <div className="rounded-xl p-3" style={{ background: "var(--canvas)" }}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
        <Icon size={13} /> {label}
      </div>
      <div className="mt-1 text-[14px] font-medium" style={{ color: "var(--text)" }}>{value}</div>
    </div>
  );
}
