import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  Plus,
  Search,
  Shield,
  Users,
  X,
} from "lucide-react";
import { apiRequest, documentationUrl, imageUrl, uploadImage } from "./api";

type Role = "ADMIN" | "FINDER" | "NORMAL_USER";
type User = {
  user_id: number;
  full_name: string;
  email: string;
  role: Role;
  account_status: string;
};
type Session = { token: string; user: User };
type Item = {
  item_id: number;
  item_name: string;
  category: string;
  report_type: "LOST" | "FOUND";
  description: string;
  location: string;
  item_date: string;
  image_path?: string | null;
  status: string;
  created_at?: string;
};
type Match = {
  match_id: number;
  lost_item_name: string;
  found_item_name: string;
  match_score: number;
  finder_response: string;
  admin_status: string;
  location?: string;
};
type Notice = {
  notification_id: number;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};
type Envelope<T> = { success: boolean; message?: string; data?: T };
type Workspace = {
  items: Item[];
  matches: Match[];
  notifications: Notice[];
  stats: Record<string, number>;
  users: User[];
  pendingFinders: User[];
  adminItems: Item[];
  adminMatches: Match[];
};
type Tab = "overview" | "reports" | "matches" | "notifications" | "users" | "review";

const emptyWorkspace: Workspace = {
  items: [],
  matches: [],
  notifications: [],
  stats: {},
  users: [],
  pendingFinders: [],
  adminItems: [],
  adminMatches: [],
};

const navByRole: Record<Role, { id: Tab; label: string; icon: typeof LayoutDashboard }[]> = {
  ADMIN: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "users", label: "People", icon: Users },
    { id: "review", label: "Review queue", icon: ClipboardList },
  ],
  FINDER: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "reports", label: "My lost reports", icon: Package },
    { id: "matches", label: "Potential matches", icon: Search },
  ],
  NORMAL_USER: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "reports", label: "My found reports", icon: Package },
    { id: "matches", label: "Matches", icon: Search },
  ],
};

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

async function loadWorkspace(token: string, role: Role): Promise<Workspace> {
  const [noticeResult, roleResult] = await Promise.all([
    apiRequest<{ notifications: Notice[] }>("/notifications", { token }),
    role === "ADMIN"
      ? Promise.all([
          apiRequest<{ data: Record<string, number> }>("/admin/dashboard", { token }),
          apiRequest<{ users: User[] }>("/admin/users", { token }),
          apiRequest<{ finders: User[] }>("/admin/finders/pending", { token }),
          apiRequest<{ items: Item[] }>("/admin/items", { token }),
          apiRequest<{ matches: Match[] }>("/admin/matches", { token }),
        ])
      : role === "FINDER"
        ? Promise.all([
            apiRequest<{ items: Item[] }>("/finder/lost-items", { token }),
            apiRequest<{ matches: Match[] }>("/finder/matches", { token }),
          ])
        : Promise.all([
            apiRequest<{ items: Item[] }>("/user/found-items", { token }),
            Promise.resolve({ matches: [] as Match[] }),
          ]),
  ]);
  if (role === "ADMIN") {
    const [stats, users, pending, items, matches] = roleResult as [
      { data: Record<string, number> },
      { users: User[] },
      { finders: User[] },
      { items: Item[] },
      { matches: Match[] },
    ];
    return {
      ...emptyWorkspace,
      notifications: noticeResult.notifications,
      stats: stats.data,
      users: users.users,
      pendingFinders: pending.finders,
      adminItems: items.items,
      adminMatches: matches.matches,
    };
  }
  const [reports, matches] = roleResult as [{ items: Item[] }, { matches: Match[] }];
  return {
    ...emptyWorkspace,
    notifications: noticeResult.notifications,
    items: reports.items,
    matches: matches.matches,
  };
}

export default function App() {
  const [session, setSession] = useState<Session | null>(() => {
    try {
      const saved = sessionStorage.getItem("claimback-session");
      return saved ? JSON.parse(saved) as Session : null;
    } catch {
      return null;
    }
  });
  const [workspace, setWorkspace] = useState(emptyWorkspace);
  const [tab, setTab] = useState<Tab>("overview");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setError("");
    loadWorkspace(session.token, session.user.role)
      .then((data) => { if (active) setWorkspace(data); })
      .catch((failure: unknown) => { if (active) setError(messageFrom(failure)); });
    return () => { active = false; };
  }, [session, refresh]);

  const role = session?.user.role;
  const title = useMemo(() => {
    if (role === "ADMIN") return "Administration";
    if (role === "FINDER") return "Finder workspace";
    return "Community workspace";
  }, [role]);

  function signOut() {
    sessionStorage.removeItem("claimback-session");
    setSession(null);
    setWorkspace(emptyWorkspace);
    setTab("overview");
    setNotice("");
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const isRegister = mode === "register";
    const body = isRegister
      ? {
          full_name: String(form.get("full_name") || ""),
          email: String(form.get("email") || ""),
          phone: String(form.get("phone") || ""),
          password: String(form.get("password") || ""),
          role: String(form.get("role") || "NORMAL_USER"),
        }
      : { email: String(form.get("email") || ""), password: String(form.get("password") || "") };
    try {
      const result = await apiRequest<Envelope<{ token: string; user: User }>>(
        isRegister ? "/auth/register" : "/auth/login",
        { method: "POST", body },
      );
      if (isRegister) {
        setNotice(result.message || "Account created. You can now sign in.");
        setMode("login");
      } else if (result.data) {
        const next = { token: result.data.token, user: result.data.user };
        sessionStorage.setItem("claimback-session", JSON.stringify(next));
        setSession(next);
      }
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy(false);
    }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !role || role === "ADMIN") return;
    const formElement = event.currentTarget;
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(formElement);
    try {
      const image = form.get("image");
      let image_path: string | undefined;
      if (image instanceof File && image.size > 0) image_path = await uploadImage(image, session.token);
      const body = {
        item_name: String(form.get("item_name") || ""),
        category: String(form.get("category") || ""),
        description: String(form.get("description") || ""),
        location: String(form.get("location") || ""),
        item_date: String(form.get("item_date") || ""),
        image_path,
      };
      const endpoint = role === "FINDER" ? "/finder/lost-items" : "/user/found-items";
      const result = await apiRequest<Envelope<unknown>>(endpoint, { method: "POST", token: session.token, body });
      setNotice(result.message || "Your report has been submitted.");
      formElement.reset();
      setTab("overview");
      setRefresh((value) => value + 1);
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy(false);
    }
  }

  async function performAction(path: string, method: string, body?: unknown, successText?: string) {
    if (!session) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<Envelope<unknown>>(path, { method, token: session.token, body });
      setNotice(successText || result.message || "Updated successfully.");
      setRefresh((value) => value + 1);
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy(false);
    }
  }

  if (!session || !role) {
    return (
      <div className="landing-page">
        <header className="landing-nav">
          <a className="brand" href="#home"><span className="brand-mark"><Search size={20} /></span>ClaimBack</a>
          <nav aria-label="Main navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#community">Our community</a>
            <a href="#questions">Questions</a>
          </nav>
          <div className="landing-nav-actions">
            <a className="nav-signin" href="#login-form">Sign in</a>
            <button className="button button-primary" onClick={() => { setMode("register"); document.getElementById("login-form")?.scrollIntoView({ behavior: "smooth" }); }}>Get started<ArrowUpRight size={15} /></button>
          </div>
        </header>
        <main>
          <section className="landing-hero" id="home">
            <div className="hero-copy">
              <span className="eyebrow">LOST SOMETHING? FOUND SOMETHING?</span>
              <h1>Good things find their way <em>back.</em></h1>
              <p>One simple place to report lost belongings, share what you’ve found, and help your community bring them home.</p>
              <div className="hero-actions">
                <a className="button button-primary" href="#login-form">Report an item<ArrowUpRight size={16} /></a>
                <a className="hero-secondary" href="#how-it-works">See how it works<ArrowUpRight size={15} /></a>
              </div>
              <div className="hero-trust"><span><CheckCircle2 size={15} /> Free to use</span><span><Shield size={15} /> Community-first</span></div>
              <div className="hero-note"><div className="hero-note-icon"><Package size={19} /></div><div><strong>Every item has a way home.</strong><span>Let’s help it get there.</span></div><div className="hero-note-check"><Check size={16} /></div></div>
            </div>
            <div className="home-auth-panel" id="login-form">
              <div className="auth-card">
                <span className="eyebrow">{mode === "login" ? "WELCOME BACK" : "JOIN THE COMMUNITY"}</span>
                <h2>{mode === "login" ? "Sign in to ClaimBack" : "Create your account"}</h2>
                <p className="muted">{mode === "login" ? "Pick up where you left off." : "It only takes a moment to get started."}</p>
                <form onSubmit={handleAuth}>
                  {mode === "register" && <>
                    <label>Full name<input name="full_name" autoComplete="name" required /></label>
                    <label>Phone number<input name="phone" type="tel" autoComplete="tel" required /></label>
                    <label>I am joining as<select name="role" defaultValue="NORMAL_USER"><option value="NORMAL_USER">Community member</option><option value="FINDER">Finder</option></select></label>
                  </>}
                  <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>
                  <label>Password<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required /></label>
                  {error && <div className="alert alert-error"><AlertCircle size={16} />{error}</div>}
                  {notice && <div className="alert alert-success"><CheckCircle2 size={16} />{notice}</div>}
                  <button className="button button-primary full-width" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}<ArrowUpRight size={17} /></button>
                </form>
                <p className="switch-mode">{mode === "login" ? "New to ClaimBack?" : "Already have an account?"} <button type="button" className="text-button" onClick={() => { setError(""); setNotice(""); setMode(mode === "login" ? "register" : "login"); }}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>
                <div className="auth-card-note"><Shield size={14} /> Your account details stay private.</div>
              </div>
            </div>
          </section>
          <section className="landing-section steps-section" id="how-it-works">
            <div className="landing-section-heading"><span className="eyebrow">A FEW SIMPLE STEPS</span><h2>Small actions. Meaningful reunions.</h2><p>Getting a lost item back shouldn’t be complicated. We make it easier for everyone.</p></div>
            <div className="steps-grid">
              <article className="step-card"><div className="step-icon"><ClipboardList size={21} /></div><span className="step-number">01</span><h3>Share the details</h3><p>Post a clear report about what was lost or found and where it happened.</p></article>
              <article className="step-card"><div className="step-icon"><Search size={21} /></div><span className="step-number">02</span><h3>Discover a match</h3><p>We look for similar reports and notify the people who may be connected.</p></article>
              <article className="step-card"><div className="step-icon"><CheckCircle2 size={21} /></div><span className="step-number">03</span><h3>Bring it back</h3><p>Confirm the details and coordinate a safe return with your community.</p></article>
            </div>
          </section>
          <section className="landing-section community-section" id="community">
            <div className="community-art"><div className="community-art-circle"><Package size={62} strokeWidth={1.2} /></div><span className="floating-badge badge-one"><MapPin size={14} /> Local reports</span><span className="floating-badge badge-two"><Check size={14} /> Reunited</span></div>
            <div className="community-copy"><span className="eyebrow">MADE FOR PEOPLE, BY PEOPLE</span><h2>Good neighbors make all the difference.</h2><p>From a misplaced key to a much-loved backpack, the right information can turn a stressful day around. ClaimBack gives your community one welcoming place to help.</p><div className="community-points"><span><CheckCircle2 size={17} /> Clear, easy-to-follow reports</span><span><CheckCircle2 size={17} /> Useful match notifications</span><span><CheckCircle2 size={17} /> A helpful review process</span></div><a className="text-button community-link" href="#login-form">Be part of it<ArrowUpRight size={15} /></a></div>
          </section>
          <section className="landing-section questions-section" id="questions">
            <div className="landing-section-heading"><span className="eyebrow">GOOD TO KNOW</span><h2>A few quick answers.</h2><p>Everything you need to get started with confidence.</p></div>
            <div className="questions-grid"><article><strong>Is ClaimBack free?</strong><p>Yes. Community members can create an account and report items at no cost.</p></article><article><strong>Who can report an item?</strong><p>Anyone with an account can report a lost or found item. Finder accounts may need approval.</p></article><article><strong>How do I know if there’s a match?</strong><p>We’ll notify you when reports look similar so you can review the details.</p></article></div>
          </section>
        </main>
        <footer className="landing-footer"><a className="brand" href="#home"><span className="brand-mark"><Search size={19} /></span>ClaimBack</a><p>A little help goes a long way.</p><div><a href="#how-it-works">How it works</a><a href={documentationUrl} target="_blank" rel="noreferrer">API documentation</a></div><span className="copyright">© {new Date().getFullYear()} ClaimBack</span></footer>
      </div>
    );
  }

  const navigation = navByRole[role];
  const reportType = role === "FINDER" ? "lost" : "found";
  const ownItems = workspace.items;
  const unread = workspace.notifications.filter((item) => !item.is_read).length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/"><span className="brand-mark"><Search size={20} /></span>ClaimBack</a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
              <Icon size={18} /><span>{label}</span>
              {id === "notifications" && unread > 0 && <span className="nav-count">{unread}</span>}
            </button>
          ))}
          <button className={`nav-item ${tab === "notifications" ? "active" : ""}`} onClick={() => setTab("notifications")}><Bell size={18} /><span>Notifications</span>{unread > 0 && <span className="nav-count">{unread}</span>}</button>
        </nav>
        <div className="sidebar-bottom">
          <a className="api-link" href={documentationUrl} target="_blank" rel="noreferrer"><Shield size={16} /> API documentation <ArrowUpRight size={14} /></a>
          <div className="user-chip"><div className="avatar">{session.user.full_name.slice(0, 1).toUpperCase()}</div><div className="user-meta"><strong>{session.user.full_name}</strong><span>{session.user.role.replace("_", " ").toLowerCase()}</span></div><button className="icon-button" aria-label="Sign out" onClick={signOut}><LogOut size={17} /></button></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar"><div><span className="eyebrow">{title}</span><h1>{tab === "overview" ? "Your dashboard" : navigation.find((item) => item.id === tab)?.label || "Notifications"}</h1></div><div className="topbar-actions"><span className="status-pill"><span /> Account {session.user.account_status.toLowerCase()}</span><button className="icon-button notification-button" aria-label="View notifications" onClick={() => setTab("notifications")}><Bell size={19} />{unread > 0 && <i />}</button></div></header>
        <div className="content">
          {error && <div className="alert alert-error page-alert"><AlertCircle size={16} />{error}<button className="icon-button" onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
          {notice && <div className="alert alert-success page-alert"><CheckCircle2 size={16} />{notice}<button className="icon-button" onClick={() => setNotice("")} aria-label="Dismiss message"><X size={15} /></button></div>}
          {tab === "overview" && role !== "ADMIN" && <UserOverview
            user={session.user}
            role={role}
            items={ownItems}
            matches={workspace.matches}
            onReport={() => setTab("reports")}
          />}
          {tab === "overview" && role === "ADMIN" && <AdminOverview stats={workspace.stats} pending={workspace.pendingFinders.length} onReview={() => setTab("review")} />}
          {tab === "reports" && role !== "ADMIN" && <ReportsPage items={ownItems} reportType={reportType} busy={busy} onSubmit={submitReport} />}
          {tab === "matches" && role !== "ADMIN" && <MatchesPage matches={workspace.matches} role={role} busy={busy} onAction={performAction} />}
          {tab === "notifications" && <NotificationsPage notices={workspace.notifications} busy={busy} onRead={(id) => performAction(`/notifications/${id}/read`, "PATCH", undefined, "Notification marked as read.")} />}
          {tab === "users" && role === "ADMIN" && <UsersPage users={workspace.users} busy={busy} onAction={performAction} />}
          {tab === "review" && role === "ADMIN" && <ReviewPage pending={workspace.pendingFinders} items={workspace.adminItems} matches={workspace.adminMatches} busy={busy} onAction={performAction} />}
        </div>
      </main>
    </div>
  );
}

function UserOverview({ user, role, items, matches, onReport }: { user: User; role: Role; items: Item[]; matches: Match[]; onReport: () => void }) {
  const openCount = items.filter((item) => item.status === "OPEN" || item.status === "MATCHED").length;
  return <>
    <section className="welcome-card"><div><span className="eyebrow">YOUR COMMUNITY, CONNECTED</span><h2>Welcome back, {user.full_name.split(" ")[0]}.</h2><p>{role === "FINDER" ? "Your lost-item reports are being compared with found reports from the community." : "Thank you for helping someone get their belongings back."}</p><button className="button button-light" onClick={onReport}><Plus size={17} />Create a {role === "FINDER" ? "lost" : "found"} report</button></div><div className="welcome-art"><Package size={74} strokeWidth={1.15} /></div></section>
    <div className="stat-grid"><StatCard label="My reports" value={items.length} icon={<ClipboardList />} /><StatCard label="Active reports" value={openCount} icon={<Clock3 />} /><StatCard label="Potential matches" value={matches.length} icon={<Search />} /></div>
    <section className="section-card"><div className="section-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h3>Your latest reports</h3></div><button className="text-button" onClick={onReport}>View and add reports <ArrowUpRight size={15} /></button></div>{items.length ? <ItemList items={items.slice(0, 4)} /> : <EmptyState title="No reports yet" text="Add a report and let the community help." />}</section>
  </>;
}

function AdminOverview({ stats, pending, onReview }: { stats: Record<string, number>; pending: number; onReview: () => void }) {
  const cards = [
    ["Registered people", stats.users ?? 0, <Users key="users" />],
    ["Active reports", stats.items ?? 0, <Package key="items" />],
    ["Potential matches", stats.matches ?? 0, <Search key="matches" />],
    ["Awaiting approval", pending, <Clock3 key="pending" />],
  ] as const;
  return <>
    <section className="welcome-card admin-welcome"><div><span className="eyebrow">CLAIMBACK CONTROL CENTER</span><h2>Keep the community moving.</h2><p>Review reports, support members, and help lost belongings find their way home.</p><button className="button button-light" onClick={onReview}><ClipboardList size={17} />Open review queue{pending > 0 && <span className="button-badge">{pending}</span>}</button></div><div className="welcome-art"><Shield size={76} strokeWidth={1.1} /></div></section>
    <div className="stat-grid">{cards.map(([label, value, icon]) => <StatCard key={label} label={label} value={value} icon={icon} />)}</div>
    <section className="section-card"><div className="section-heading"><div><span className="eyebrow">ADMINISTRATION</span><h3>Platform snapshot</h3></div><span className="subtle-text">Live totals</span></div><div className="snapshot-row"><div><span>Notifications</span><strong>{stats.notifications ?? 0}</strong></div><div><span>Activity records</span><strong>{stats.activity_logs ?? 0}</strong></div><div><span>Admin actions</span><strong>{stats.admin_actions ?? 0}</strong></div></div></section>
  </>;
}

function ReportsPage({ items, reportType, busy, onSubmit }: { items: Item[]; reportType: string; busy: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="two-column"><section className="section-card"><div className="section-heading"><div><span className="eyebrow">ADD TO THE COMMUNITY</span><h3>Report a {reportType} item</h3></div><span className="soft-icon"><Plus size={18} /></span></div><form className="report-form" onSubmit={onSubmit}><label>Item name<input name="item_name" placeholder="e.g. Blue backpack" required maxLength={120} /></label><div className="form-row"><label>Category<select name="category" required defaultValue=""><option value="" disabled>Select a category</option>{["Electronics", "Bags", "Documents", "Clothing", "Jewelry", "Keys", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label><label>Date {reportType === "lost" ? "lost" : "found"}<input name="item_date" type="date" required max={new Date().toISOString().slice(0, 10)} /></label></div><label>Location<input name="location" placeholder="Where was it last seen?" required maxLength={160} /></label><label>Description<textarea name="description" rows={4} placeholder="Share helpful details such as color, brand, or identifying marks." required maxLength={2000} /></label><label className="upload-field">Photo <span>(optional · JPEG, PNG or WebP, up to 5 MB)</span><input name="image" type="file" accept="image/jpeg,image/png,image/webp" /></label><button className="button button-primary" type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit report"}<ArrowUpRight size={16} /></button></form></section><section className="section-card"><div className="section-heading"><div><span className="eyebrow">YOUR ACTIVITY</span><h3>Your reports</h3></div><span className="count-pill">{items.length}</span></div>{items.length ? <ItemList items={items} /> : <EmptyState title="Nothing reported yet" text="Your reports will appear here after you submit one." />}</section></div>;
}

function MatchesPage({ matches, role, busy, onAction }: { matches: Match[]; role: Role; busy: boolean; onAction: (path: string, method: string, body?: unknown) => void }) {
  return <section className="section-card"><div className="section-heading"><div><span className="eyebrow">SMART SUGGESTIONS</span><h3>Potential matches</h3><p className="muted">We compare item descriptions and locations to find a possible connection.</p></div><span className="count-pill">{matches.length}</span></div>{matches.length ? <div className="match-list">{matches.map((match) => <article className="match-card" key={match.match_id}><div className="match-icon"><Search size={20} /></div><div className="match-copy"><div className="match-title"><strong>{match.lost_item_name} <span>↔</span> {match.found_item_name}</strong><span className="match-score">{match.match_score}% match</span></div><p>{match.location ? <><MapPin size={14} />{match.location}<span className="separator">·</span></> : null} Status: {String(match.finder_response || match.admin_status || "PENDING").toLowerCase().replace("_", " ")}</p></div>{role === "FINDER" && match.finder_response === "PENDING" && <div className="match-actions"><button className="button button-outline" disabled={busy} onClick={() => onAction(`/finder/matches/${match.match_id}/response`, "PATCH", { response: "REJECTED" })}><X size={15} />Not mine</button><button className="button button-primary" disabled={busy} onClick={() => onAction(`/finder/matches/${match.match_id}/response`, "PATCH", { response: "CONFIRMED" })}><Check size={15} />It's mine</button></div>}</article>)}</div> : <EmptyState title="No matches yet" text="When reports look similar, we'll show the possible match here." />}</section>;
}

function NotificationsPage({ notices, busy, onRead }: { notices: Notice[]; busy: boolean; onRead: (id: number) => void }) {
  return <section className="section-card"><div className="section-heading"><div><span className="eyebrow">STAY IN THE LOOP</span><h3>Notifications</h3></div><span className="count-pill">{notices.length}</span></div>{notices.length ? <div className="notice-list">{notices.map((item) => <article className={`notice-row ${item.is_read ? "read" : ""}`} key={item.notification_id}><div className="notice-icon"><Bell size={17} /></div><div className="notice-copy"><strong>{item.title}</strong><p>{item.message}</p><time>{new Date(item.created_at).toLocaleString()}</time></div>{!item.is_read && <button className="button button-outline small" disabled={busy} onClick={() => onRead(item.notification_id)}>Mark read</button>}</article>)}</div> : <EmptyState title="You're all caught up" text="Updates about your reports and matches will appear here." />}</section>;
}

function UsersPage({ users, busy, onAction }: { users: User[]; busy: boolean; onAction: (path: string, method: string, body?: unknown) => void }) {
  return <section className="section-card"><div className="section-heading"><div><span className="eyebrow">COMMUNITY DIRECTORY</span><h3>People</h3></div><span className="count-pill">{users.length}</span></div><div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>{users.map((user) => <tr key={user.user_id}><td><strong>{user.full_name}</strong></td><td>{user.email}</td><td>{user.role.replace("_", " ").toLowerCase()}</td><td><span className={`table-status ${user.account_status.toLowerCase()}`}>{user.account_status.toLowerCase()}</span></td><td>{user.role !== "ADMIN" && <select className="inline-select" value={user.account_status} disabled={busy} onChange={(event) => onAction(`/admin/users/${user.user_id}/status`, "PATCH", { status: event.target.value })}><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="REJECTED">Rejected</option></select>}</td></tr>)}</tbody></table></div></section>;
}

function ReviewPage({ pending, items, matches, busy, onAction }: { pending: User[]; items: Item[]; matches: Match[]; busy: boolean; onAction: (path: string, method: string, body?: unknown) => void }) {
  return <div className="review-grid"><section className="section-card"><div className="section-heading"><div><span className="eyebrow">ACCOUNT APPROVAL</span><h3>Finder registrations</h3></div><span className="count-pill">{pending.length}</span></div>{pending.length ? pending.map((user) => <div className="review-row" key={user.user_id}><div className="avatar">{user.full_name.slice(0, 1).toUpperCase()}</div><div className="review-copy"><strong>{user.full_name}</strong><span>{user.email}</span></div><button className="icon-action approve" title="Approve finder" disabled={busy} onClick={() => onAction(`/admin/finders/${user.user_id}/approve`, "PATCH")}><Check size={17} /></button><button className="icon-action reject" title="Reject finder" disabled={busy} onClick={() => onAction(`/admin/finders/${user.user_id}/reject`, "PATCH")}><X size={17} /></button></div>) : <EmptyState title="All clear" text="There are no finder accounts waiting for approval." />}</section><section className="section-card"><div className="section-heading"><div><span className="eyebrow">CONTENT MODERATION</span><h3>Recent reports</h3></div><span className="count-pill">{items.length}</span></div>{items.length ? items.slice(0, 8).map((item) => <div className="review-item" key={item.item_id}><div><strong>{item.item_name}</strong><span>{item.report_type.toLowerCase()} · {item.location}</span></div><button className="button button-outline small" disabled={busy || item.status === "CLOSED"} onClick={() => onAction(`/admin/items/${item.item_id}`, "DELETE")}>{item.status === "CLOSED" ? "Closed" : "Close report"}</button></div>) : <EmptyState title="No reports" text="Community reports will appear here." />}</section><section className="section-card review-wide"><div className="section-heading"><div><span className="eyebrow">MATCH OVERSIGHT</span><h3>Suggested matches</h3></div><span className="count-pill">{matches.length}</span></div>{matches.length ? <div className="table-wrap"><table><thead><tr><th>Lost item</th><th>Found item</th><th>Score</th><th>Review status</th></tr></thead><tbody>{matches.map((match) => <tr key={match.match_id}><td>{match.lost_item_name}</td><td>{match.found_item_name}</td><td>{match.match_score}%</td><td><select className="inline-select" value={match.admin_status || "REVIEWED"} disabled={busy} onChange={(event) => onAction(`/admin/matches/${match.match_id}/review`, "PATCH", { status: event.target.value })}><option value="REVIEWED">Reviewed</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select></td></tr>)}</tbody></table></div> : <EmptyState title="No matches to review" text="Suggested matches will appear here." />}</section></div>;
}

function ItemList({ items }: { items: Item[] }) {
  return <div className="item-list">{items.map((item) => <article className="item-row" key={item.item_id}><div className="item-thumb">{item.image_path ? <img src={imageUrl(item.image_path)} alt="" /> : <Package size={20} />}</div><div className="item-copy"><strong>{item.item_name}</strong><span>{item.category} <span className="separator">·</span> <MapPin size={13} />{item.location}</span></div><span className={`table-status ${item.status.toLowerCase()}`}>{item.status.toLowerCase()}</span></article>)}</div>;
}

function StatCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return <article className="stat-card"><div className="stat-top"><span>{label}</span><span className="stat-icon">{icon}</span></div><strong>{value}</strong><span className="stat-foot">in your workspace</span></article>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div className="empty-icon"><Package size={22} /></div><strong>{title}</strong><p>{text}</p></div>;
}
