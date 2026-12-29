import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Icon, { type IconName } from "./Icon";
import {
  categories,
  formatDate,
  locations,
  type Account,
  type Claim,
  type ClaimDetails,
  type Item,
} from "./lostlink";
import {
  accountFrom,
  decideClaim,
  loadClaimReview,
  type ClaimReview,
  listClaims,
  listItems,
  listNotifications,
  readNotifications,
  signIn,
  submitClaim,
  submitReport,
  supabase,
} from "./supabase";
import useAccountList, { type ListState } from "./useAccountList";

type Screen =
  | "login"
  | "home"
  | "report"
  | "discover"
  | "lost"
  | "found"
  | "detail"
  | "claim"
  | "verify"
  | "claim-done"
  | "reports"
  | "report-done"
  | "alerts"
  | "account"
  | "claim-review";
type Route = { screen: Screen; id?: string; tab?: number; query?: string };
const nav: [Screen, string, IconName][] = [
  ["home", "Home", "home"],
  ["discover", "Browse", "search"],
  ["report", "Report", "plus"],
  ["reports", "My Reports", "file"],
  ["account", "Profile", "user"],
];
const start: Route = { screen: "login" };
const titles: Partial<Record<Screen, string>> = {
  discover: "Browse Items",
  report: "Report an Item",
  lost: "Report Lost Item",
  found: "Report Found Item",
  detail: "Item Detail",
  claim: "Claim This Item",
  verify: "Owner Verification",
  reports: "My Reports",
  alerts: "Notifications",
  account: "My Profile",
  "claim-review": "Review Ownership Claim",
};
const fieldValue = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

function Button({
  children,
  onClick,
  secondary,
  type = "button",
  busy,
  icon,
}: {
  children: ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  type?: "submit" | "button";
  busy?: boolean;
  icon?: IconName;
}) {
  return (
    <button
      className={`button ${secondary ? "secondary" : "primary"}`}
      type={type}
      onClick={onClick}
      disabled={busy}
    >
      {busy ? <span className="spinner" /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
function Brand({ hero = false }: { hero?: boolean }) {
  return (
    <div className={`brand ${hero ? "brand-hero" : ""}`}>
      <span><Icon name="search" /></span>
      <div>
        <strong>
          Lost<span>Link</span>
        </strong>
        {hero && <small>UNIMAS Lost &amp; Found Community</small>}
      </div>
    </div>
  );
}
function Field({ label, icon, children }: { label: string; icon?: IconName; children: ReactNode }) {
  return (
    <label className="field">
      <span>
        {icon && <Icon name={icon} />}
        {label}
      </span>
      {children}
    </label>
  );
}
function Select({
  label,
  options,
  empty,
  name,
  value,
  onChange,
  icon,
}: {
  label: string;
  options: string[];
  empty: string;
  name?: string;
  value?: string;
  onChange?: (value: string) => void;
  icon?: IconName;
}) {
  return (
    <Field label={label} icon={icon}>
      <select
        name={name}
        required={!!name}
        value={value}
        defaultValue={value === undefined ? "" : undefined}
        onChange={onChange && ((event) => onChange(event.target.value))}
      >
        <option value="">{empty}</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </Field>
  );
}
function Panel({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="panel stack">
      <h2>
        <span className="tile mint">
          <Icon name={icon} />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}
function Photo({ item, large = false }: { item: Item; large?: boolean }) {
  return (
    <div className={`photo ${large ? "large-photo" : ""}`}>
      {item.photo ? (
        <img src={item.photo} alt={item.name} />
      ) : (
        <>
          <Icon name={item.kind} />
          <span>{large ? `${item.name} photo` : "Item photo"}</span>
        </>
      )}
    </div>
  );
}
function Badge({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function ItemCard({
  item,
  onView,
  badge,
  submitted,
}: {
  item: Item;
  onView: () => void;
  badge?: string;
  submitted?: string;
}) {
  return (
    <article className="item-card">
      <Photo item={item} />
      <div className="item-meta">
        <h3>{item.name}</h3>
        <p>
          <Icon name="pin" />
          {item.location}
        </p>
        <p>
          <Icon name="calendar" />
          {submitted ? `Submitted ${formatDate(submitted)}` : formatDate(item.date)}
        </p>
        <button
          className="text-button"
          onClick={onView}
          aria-label={`View details for ${item.name}`}
        >
          View Details <span aria-hidden="true">→</span>
        </button>
      </div>
      <Badge tone={item.type === "Lost" && !badge ? "lost" : ""}>{badge ?? item.type}</Badge>
    </article>
  );
}
function Notice({ children, icon = "shield" }: { children: ReactNode; icon?: IconName }) {
  return (
    <div className="notice">
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}
function ErrorMessage({ error }: { error: string }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;
}
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Something went wrong. Please try again.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, clearError: () => setError("") };
}
function Login() {
  const [message, setMessage] = useState<string>();
  const [create, setCreate] = useState(false);
  const [visible, setVisible] = useState(false);
  const action = useAction();
  return (
    <div className="login">
      <header className="login-hero">

        <div className="hero-inner">
          <Brand hero />
          
        </div>
      </header>
      <main className="login-sheet">
        <form
          key={String(create)}
          className="login-form stack"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setMessage(undefined);
            void action.run(async () => {
              setMessage(
                await signIn(fieldValue(data, "email"), String(data.get("password")), create),
              );
            });
          }}
        >
          <div>
            <h1>{create ? "Create your account" : "Welcome back"}</h1>
            <p className="muted">
              {create
                ? "Join LostLink with your university account"
                : "Sign in with your university account"}
            </p>
          </div>
          <Field label="Email address" icon="user">
            <input
              name="email"
              type="email"
              placeholder="student@siswa.unimas.my"
              autoComplete="email"
              required
            />
          </Field>
          <div className="password">
            <Field label="Password" icon="lock">
              <input
                name="password"
                type={visible ? "text" : "password"}
                placeholder={create ? "At least 8 characters" : "Enter your password"}
                autoComplete={create ? "new-password" : "current-password"}
                required
                minLength={8}
              />
            </Field>
            <button
              type="button"
              className="eye"
              onClick={() => setVisible(!visible)}
              aria-label={visible ? "Hide password" : "Show password"}
              aria-pressed={visible}
            >
              <Icon name="eye" />
            </button>
          </div>
          <ErrorMessage error={action.error} />
          <Button type="submit" busy={action.busy}>
            {action.busy ? "Please wait…" : create ? "Create Account" : "Login to LostLink"}
          </Button>
          <p className="switch">
            {create ? "Already on LostLink?" : "New to LostLink?"}{" "}
            <button
              type="button"
              className="text-button"
              disabled={action.busy}
              onClick={() => {
                setCreate(!create);
                setVisible(false);
                action.clearError();
                setMessage(undefined);
              }}
            >
              {create ? "Sign In" : "Create Account"}
            </button>
          </p>
          {message && (
            <p className="demo-note" role="status">
              {message}
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
function SearchBox({
  value,
  setValue,
  onSearch,
  placeholder = "Search for lost or found items…",
}: {
  value: string;
  setValue: (value: string) => void;
  onSearch: () => void;
  placeholder?: string;
}) {
  return (
    <form
      className="search-box"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <Icon name="search" />
      <input
        type="search"
        aria-label="Search items"
        placeholder={placeholder}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="submit">Search</button>
    </form>
  );
}
function ListFeedback({
  state,
  retry,
  label,
}: {
  state: ListState<unknown>;
  retry: () => void;
  label: string;
}) {
  if (state.status === "loading")
    return (
      <p className="muted" role="status">
        Loading {label}…
      </p>
    );
  if (state.status === "error")
    return (
      <div className="stack">
        <ErrorMessage error={state.message} />
        <button className="text-button self-start" onClick={retry}>
          Retry {label}
        </button>
      </div>
    );
  return null;
}
function Home({
  account,
  reports,
  retry,
  go,
  view,
}: {
  account: Account;
  reports: ListState<Item>;
  retry: () => void;
  go: (route: Route) => void;
  view: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const recent =
    reports.status === "ready"
      ? reports.rows.filter((item) => item.type === "Found").slice(0, 3)
      : undefined;
  return (
    <>
      <div className="intro">
        <h1>Hello, {account.name}!</h1>
        <p className="muted">Welcome to your LostLink dashboard.</p>
      </div>
      <section className="blue-hero">
        <div>
          <h2>Lost something?</h2>
          <p>Report your missing item and let the community help you.</p>
        </div>
        <Button icon="plus" onClick={() => go({ screen: "report" })}>Report an Item</Button>
      </section>
      <section className="overview">
        <h2>Quick Overview</h2>
        <div className="two">
          <button className="stat" onClick={() => go({ screen: "discover", tab: 1 })}>
            <Icon name="search" />
            <strong>{reports.status === "ready" ? reports.rows.length : "—"}</strong>
            All Reports
          </button>
          <button className="stat" onClick={() => go({ screen: "reports" })}>
            <Icon name="file" />
            <strong>{reports.status === "ready" ? reports.rows.filter(row => row.owner === account.id).length : "—"}</strong>
            My Reports
          </button>
        </div>
      </section>
      <section className="explore">
        <h2>Explore LostLink</h2>
        <div className="explore-actions">
          <Button secondary icon="search" onClick={() => go({ screen: "discover" })}>Browse Items</Button>
          <Button secondary icon="file" onClick={() => go({ screen: "reports" })}>My Reports</Button>
          <Button secondary icon="user" onClick={() => go({ screen: "account" })}>My Profile</Button>
        </div>
      </section>
      <section className="stack">
        <SearchBox value={query} setValue={setQuery}
          onSearch={() => go({ screen: "discover", query, tab: 1 })}
          placeholder="What are you looking for?" />
      </section>
      <section className="stack">
        <div className="between">
          <h2>Recent Found Items</h2>
          <button className="text-button" onClick={() => go({ screen: "discover" })}>
            See All
          </button>
        </div>
        {recent ? (
          recent.length ? (
            <div className="item-grid">
              {recent.map((item) => (
                <ItemCard key={item.id} item={item} onView={() => view(item.id)} />
              ))}
            </div>
          ) : (
            <p className="muted">No found items have been reported yet.</p>
          )
        ) : (
          <ListFeedback state={reports} retry={retry} label="reports" />
        )}
      </section>
    </>
  );
}
const initialFilters = { query: "", location: "", date: "", status: "Found" };
function Discover({
  showAll,
  items,
  initialQuery = "",
  view,
}: {
  items: Item[];
  initialQuery?: string;
  showAll: boolean;
  view: (id: string) => void;
}) {
  const [draft, setDraft] = useState(() => ({ ...initialFilters, status: showAll ? "" : initialFilters.status, query: initialQuery }));
  const [applied, setApplied] = useState(draft);
  const [category, setCategory] = useState("");
  const patch = (change: Partial<typeof draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const shown = items.filter(
    (item) =>
      (!applied.status || applied.status === item.type) &&
      (!category || category === item.category) &&
      (!applied.location || applied.location === item.location) &&
      (!applied.date || applied.date === item.date) &&
      `${item.name} ${item.description} ${item.location}`
        .toLowerCase()
        .includes(applied.query.trim().toLowerCase()),
  );
  return (
    <>
      <SearchBox
        value={draft.query}
        setValue={(query) => patch({ query })}
        onSearch={() => setApplied(draft)}
      />
      <div className="chips" aria-label="Category filters">
        {["", ...categories].map((entry) => (
          <button
            type="button"
            key={entry}
            aria-pressed={entry === category}
            onClick={() => setCategory(entry)}
          >
            {entry || "All"}
          </button>
        ))}
      </div>
      <form
        className="panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(draft);
        }}
      >
        <div className="between">
          <h2>
            <Icon name="filter" />
            Refine Results
          </h2>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setDraft(initialFilters);
              setApplied(initialFilters);
              setCategory("");
            }}
          >
            Clear All
          </button>
        </div>
        <div className="filters">
          <Select
            label="Location"
            icon="pin"
            empty="All locations"
            options={locations}
            value={draft.location}
            onChange={(location) => patch({ location })}
          />
          <Field label="Date" icon="calendar">
            <input
              type="date"
              value={draft.date}
              onChange={(event) => patch({ date: event.target.value })}
            />
          </Field>
          <Select
            label="Status"
            icon="tag"
            empty="All statuses"
            options={["Found", "Lost"]}
            value={draft.status}
            onChange={(status) => patch({ status })}
          />
          <Button type="submit">Apply</Button>
        </div>
      </form>
      <div className="between">
        <h2 role="status">
          {shown.length} {shown.length === 1 ? "item" : "items"} found
        </h2>
        <small className="muted">Newest first</small>
      </div>
      {shown.length ? (
        <div className="item-grid">
          {shown.map((item) => (
            <ItemCard key={item.id} item={item} onView={() => view(item.id)} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <Icon name="search" />
          <h2>No matching items</h2>
          <p>Try a different search or clear the filters.</p>
        </div>
      )}
    </>
  );
}
function Detail({
  item,
  canClaim,
  claimed,
  go,
}: {
  item: Item;
  canClaim: boolean;
  claimed: boolean;
  go: (route: Route) => void;
}) {
  return (
    <>
      <div className="detail-photo">
        <Photo item={item} large />
        <Badge tone={item.type === "Lost" ? "lost" : "teal"}>
          {item.status === "Resolved" ? "Resolved" : item.type === "Found" ? "Available" : "Lost"}
        </Badge>
      </div>
      <div className="stack">
        <div>
          <div className="inline-meta">
            <Badge>{item.category}</Badge>
            <span className="muted">Item #{item.id}</span>
          </div>
          <h2 className="item-title">{item.name}</h2>
        </div>
        <div className="two">
          <div className="fact">
            <Icon name="pin" />
            <small>{item.type === "Lost" ? "Last known location" : "Found at"}</small>
            <strong>{item.location}</strong>
          </div>
          <div className="fact">
            <Icon name="calendar" />
            <small>Date {item.type.toLowerCase()}</small>
            <strong>{formatDate(item.date)}</strong>
          </div>
        </div>
        <div>
          <h2>Description</h2>
          <p className="muted description">{item.description}</p>
          {item.colour && <p className="muted">Colour: {item.colour}</p>}
        </div>
        {canClaim && (
          <>
            <Notice>
              Private contents are hidden. You’ll verify ownership during the claim process.
            </Notice>
            <Button icon="shield" onClick={() => go({ screen: "claim", id: item.id })}>
              Claim This Item
            </Button>
          </>
        )}
        {claimed && (
          <Notice icon="clock">
            You’ve already submitted a claim for this item. Check My Reports for its status.
          </Notice>
        )}
      </div>
    </>
  );
}
function Upload({ file, onChange }: { file?: File; onChange: (file?: File) => void }) {
  const [error, setError] = useState("");
  return (
    <div className="stack upload-area">
      <label className="upload">
        <input
          type="file"
          accept="image/jpeg,image/png"
          aria-label="Upload a photo"
          onChange={(event) => {
            const next = event.target.files?.[0];
            if (!next) return;
            if (!["image/jpeg", "image/png"].includes(next.type) || next.size > 5_000_000) {
              setError("Choose a JPG or PNG image no larger than 5 MB.");
              event.target.value = "";
              return;
            }
            setError("");
            onChange(next);
            event.target.value = "";
          }}
        />
        <Icon name="upload" />
        <strong>{file?.name ?? "Upload a photo"}</strong>
        <small>JPG or PNG · Optional · Up to 5 MB</small>
      </label>
      {file && (
        <button
          className="text-button self-start"
          type="button"
          onClick={() => {
            onChange();
            setError("");
          }}
        >
          Remove photo
        </button>
      )}
      <ErrorMessage error={error} />
    </div>
  );
}
function ReportForm({
  lost,
  onDone,
  back,
}: {
  lost: boolean;
  onDone: (item: Item) => void;
  back: () => void;
}) {
  const [photo, setPhoto] = useState<File>();
  const action = useAction();
  const type = lost ? "Lost" : "Found";
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void action.run(async () => {
      const report = await submitReport({
        type,
        name: fieldValue(data, "name"),
        category: fieldValue(data, "category"),
        colour: fieldValue(data, "colour"),
        date: fieldValue(data, "date"),
        location: fieldValue(data, "location"),
        description: fieldValue(data, "description"),
        photo,
      });
      onDone(report);
    });
  };
  return (
    <form className="stack" onSubmit={submit}>
      <Notice icon={lost ? "search" : "plus"}>
        <strong>
          {lost ? "Let the campus help you search" : "Help reunite an item with its owner"}
        </strong>
        <p>Add clear details without sharing sensitive information.</p>
      </Notice>
      <Panel title="Item Information" icon="tag">
        <Field label="Item Name">
          <input name="name" placeholder="e.g. Black Wallet" required maxLength={80} />
        </Field>
        <div className="two">
          <Select label="Category" name="category" empty="Select a category" options={categories} />
          <Field label="Colour (optional)">
            <input name="colour" placeholder="e.g. Black" maxLength={40} />
          </Field>
        </div>
      </Panel>
      <Panel title="Item Description" icon="file">
        <Field label="Description">
          <textarea
            name="description"
            rows={3}
            placeholder="Brand, size, condition, or visible marks…"
            required
            maxLength={1000}
          />
        </Field>
      </Panel>
      <Panel title="Date and Location" icon="pin">
        <div className="two">
          <Field label={`Date ${type}`} icon="calendar">
            <input
              name="date"
              type="date"
              required
              max={new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kuching" }).format(
                new Date(),
              )}
            />
          </Field>
          <Select
            label={lost ? "Last Known Location" : "Location Found"}
            icon="pin"
            name="location"
            empty="Select a location"
            options={locations}
          />
        </div>
      </Panel>
      <Panel title="Photo Upload" icon="camera">
        <Upload file={photo} onChange={setPhoto} />
      </Panel>
      <ErrorMessage error={action.error} />
      <div className="form-actions">
        <Button type="submit" busy={action.busy} icon="check">
          {action.busy ? "Submitting report…" : "Submit Report"}
        </Button>
        <Button secondary onClick={back} busy={action.busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
function Steps({ active }: { active: number }) {
  return (
    <ol className="steps">
      {["Claim details", "Verify ownership"].map((name, index) => (
        <li key={name} aria-current={active === index + 1 ? "step" : undefined}>
          <span className={active >= index + 1 ? "teal" : ""}>{index + 1}</span>
          {name}
        </li>
      ))}
    </ol>
  );
}
function Summary({ item }: { item: Item }) {
  return (
    <div className="item-card summary">
      <Photo item={item} />
      <div className="item-meta">
        <Badge>Available</Badge>
        <h3>{item.name}</h3>
        <p>
          <Icon name="pin" />
          {item.location}
        </p>
      </div>
    </div>
  );
}
function ClaimForm({
  item,
  draft,
  next,
  cancel,
}: {
  item: Item;
  draft?: ClaimDetails;
  next: (details: ClaimDetails) => void;
  cancel: () => void;
}) {
  const [error, setError] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const details = {
          reason: fieldValue(data, "reason"),
          features: fieldValue(data, "features"),
          contact: fieldValue(data, "contact"),
        };
        if (Object.values(details).some((value) => !value)) {
          setError("Complete all claim details to continue.");
          return;
        }
        next(details);
      }}
    >
      <Steps active={1} />
      <Summary item={item} />
      <Notice>
        <strong>Help us confirm it’s yours.</strong>
        <p>Your answers are private. Do not include passwords or government ID numbers.</p>
      </Notice>
      <Panel title="Your claim" icon="file">
        <Field label="Why are you claiming this item?">
          <textarea
            name="reason"
            rows={3}
            placeholder="Explain how and where you lost it…"
            required
            defaultValue={draft?.reason}
            maxLength={1000}
          />
        </Field>
        <Field label="Unique characteristics">
          <textarea
            name="features"
            rows={3}
            placeholder="Describe a mark, brand, or other detail…"
            required
            defaultValue={draft?.features}
            maxLength={1000}
          />
        </Field>
        <Field label="Contact information" icon="user">
          <input
            name="contact"
            placeholder="Phone number or university email"
            required
            defaultValue={draft?.contact}
            maxLength={120}
          />
        </Field>
      </Panel>
      <ErrorMessage error={error} />
      <div className="form-actions">
        <Button type="submit">Continue to Verification</Button>
        <Button secondary onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
function Verify({
  item,
  draft,
  done,
  back,
}: {
  item: Item;
  draft: ClaimDetails;
  done: (claim: Claim) => void;
  back: () => void;
}) {
  const [photo, setPhoto] = useState<File>();
  const action = useAction();
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const proof = fieldValue(new FormData(event.currentTarget), "proof");
        void action.run(async () => done(await submitClaim(item, draft, { proof, photo })));
      }}
    >
      <Steps active={2} />
      <div className="notice verify-notice">
        <Icon name="shield" />
        <div>
          <strong>Verify your ownership</strong>
          <p>Provide a detail only the rightful owner is likely to know.</p>
        </div>
      </div>
      <Summary item={item} />
      <Panel title="Verification details" icon="lock">
        <Field label="Describe a unique identifying feature of your item.">
          <textarea
            name="proof"
            rows={5}
            placeholder="For example: a scratch, label, or hidden feature…"
            required
            maxLength={1500}
          />
        </Field>
        <p className="field-caption">Supporting photo (optional)</p>
        <Upload file={photo} onChange={setPhoto} />
      </Panel>
      <ErrorMessage error={action.error} />
      <div className="form-actions">
        <Button icon="shield" type="submit" busy={action.busy}>
          {action.busy ? "Submitting claim…" : "Submit Verification"}
        </Button>
        <Button secondary busy={action.busy} onClick={back}>
          Back to Claim Details
        </Button>
      </div>
    </form>
  );
}
function Confirmation({
  claim,
  id,
  item,
  go,
}: {
  claim: boolean;
  id?: string;
  item?: Item;
  go: (route: Route) => void;
}) {
  return (
    <div className="confirmation">
      <section className="success" role="status">
        <span className="success-mark">
          <Icon name="check" />
        </span>
        <Badge>Submission complete</Badge>
        <h1>{claim ? "Claim Submitted" : "Report Submitted!"}</h1>
        <p className="muted">
          {claim
            ? "Your claim has been submitted successfully and is awaiting review."
            : `Your ${item?.type.toLowerCase() ?? "item"} report has been successfully submitted.`}
        </p>
        {id && <p className="reference">Reference: {id}</p>}
        <div className="panel next">
          <h2>
            <Icon name="clock" />
            What happens next?
          </h2>
          <p className="muted">
            Track the status of your {claim ? "claim" : "report"} from My Reports.
          </p>
        </div>
      </section>
      <div className="form-actions">
        <Button
          onClick={() => go({ screen: "reports", tab: claim ? 2 : item?.type === "Found" ? 1 : 0 })}
        >
          {claim ? "View My Claims" : "View My Reports"}
        </Button>
        <Button secondary onClick={() => go({ screen: "home" })}>
          Back to Home
        </Button>
      </div>
    </div>
  );
}
function Reports({
  initial,
  account,
  claims,
  items,
  retryReports,
  retryClaims,
  go,
  view,
}: {
  initial: number;
  account: Account;
  claims: ListState<Claim>;
  items: ListState<Item>;
  retryReports: () => void;
  retryClaims: () => void;
  go: (route: Route) => void;
  view: (id: string) => void;
}) {
  const [active, setActive] = useState(initial);
  const tabs = ["Lost Items", "Found Items", "My Claims"];
  const claimsTab = active === 2;
  const waitingOnClaims = claimsTab && claims.status !== "ready";
  const emptyClaims = claimsTab && claims.status === "ready" && claims.rows.length === 0;
  const reports = emptyClaims
    ? []
    : waitingOnClaims || items.status !== "ready"
      ? undefined
      : claimsTab && claims.status === "ready"
        ? claims.rows.flatMap((claim) => {
            const item = items.rows.find((entry) => entry.id === claim.itemId);
            return item ? [{ item, status: claim.status, date: claim.date }] : [];
          })
        : items.rows
            .filter(
              (item) =>
                item.owner === account.id && item.type === (active === 0 ? "Lost" : "Found"),
            )
            .map((item) => ({ item, status: item.status, date: item.createdAt.slice(0, 10) }));
  return (
    <>
      <div className="tabs" aria-label="Report type">
        {tabs.map((tab, index) => (
          <button key={tab} onClick={() => setActive(index)} aria-pressed={active === index}>
            {tab}
          </button>
        ))}
      </div>
      <div className="between">
        <div>
          <h2>{tabs[active]}</h2>
          {reports && (
            <p className="muted" role="status">
              {reports.length} submitted {reports.length === 1 ? "item" : "items"}
            </p>
          )}
        </div>
        <button
          className="small-primary"
          onClick={() =>
            go({ screen: active === 0 ? "lost" : active === 1 ? "found" : "discover" })
          }
        >
          <Icon name={active === 2 ? "search" : "plus"} />
          {active === 2 ? "Discover Items" : "New Report"}
        </button>
      </div>
      {!reports ? (
        <ListFeedback
          state={waitingOnClaims ? claims : items}
          retry={waitingOnClaims ? retryClaims : retryReports}
          label={waitingOnClaims ? "claims" : "reports"}
        />
      ) : reports.length ? (
        <div className="item-grid">
          {reports.map(({ item, status, date }) => (
            <ItemCard
              key={item.id}
              item={item}
              badge={status}
              submitted={date}
              onView={() => view(item.id)}
            />
          ))}
        </div>
      ) : (
        <div className="empty">
          <Icon name="file" />
          <h2>{active === 2 ? "No claims yet" : "No reports yet"}</h2>
          <p>
            {active === 2
              ? "Submit a claim from the detail page of a found item."
              : "Your submitted reports will appear here."}
          </p>
        </div>
      )}
    </>
  );
}
function ReviewClaim({
  owner,
  id,
  onDecision,
}: {
  owner: string;
  id: string;
  onDecision: (reportId: string, status: "Approved" | "Rejected") => void;
}) {
  const [claim, setClaim] = useState<ClaimReview>();
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<"Approved" | "Rejected">();
  const action = useAction();
  useEffect(() => {
    let active = true;
    void loadClaimReview(owner, id).then(
      (result) => {
        if (active) setClaim(result);
      },
      (error) => {
        if (active)
          setLoadError(error instanceof Error ? error.message : "Could not load this claim.");
      },
    );
    return () => {
      active = false;
    };
  }, [owner, id, attempt]);
  const reload = () => {
    setClaim(undefined);
    setLoadError("");
    setAttempt((value) => value + 1);
  };
  if (loadError)
    return (
      <>
        <ErrorMessage error={loadError} />
        <Button secondary onClick={reload}>
          Retry claim
        </Button>
      </>
    );
  if (!claim) return <p role="status">Loading ownership claim…</p>;
  return (
    <>
      <Panel title={claim.report.item_name} icon="file">
        <p role="status">{claim.status}</p>
      </Panel>
      <Panel title="Ownership verification" icon="shield">
        <dl className="stack">
          {[
            ["Reason for claiming", claim.reason],
            ["Unique characteristics", claim.features],
            ["Verification details", claim.ownership_verification_details],
            ["Contact details", claim.contact],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>
                <strong>{label}</strong>
              </dt>
              <dd className="muted break-words whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
        {claim.evidenceUrl ? (
          <a className="text-button" href={claim.evidenceUrl} target="_blank" rel="noreferrer">
            Open supporting evidence ↗
          </a>
        ) : claim.evidenceError ? (
          <>
            <ErrorMessage error={claim.evidenceError} />
            <Button secondary onClick={reload}>
              Reload claim
            </Button>
          </>
        ) : (
          <p className="muted">No supporting photo attached.</p>
        )}
      </Panel>
      <ErrorMessage error={action.error} />
      {claim.status === "Claim Pending" &&
        (choice ? (
          <>
            <Notice>
              {choice === "Approved"
                ? "Approve this claim and mark the found item resolved?"
                : "Reject this ownership claim?"}{" "}
              The claimant will be notified.
            </Notice>
            <div className="form-actions">
              <Button
                busy={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await decideClaim(owner, id, choice);
                    setClaim({ ...claim, status: choice });
                    setChoice(undefined);
                    onDecision(claim.report_id, choice);
                  })
                }
              >
                {action.busy
                  ? "Saving…"
                  : choice === "Approved"
                    ? "Confirm approval"
                    : "Confirm rejection"}
              </Button>
              <Button
                secondary
                busy={action.busy}
                onClick={() => {
                  setChoice(undefined);
                  action.clearError();
                }}
              >
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <div className="form-actions">
            {claim.report.status === "Active" && (
              <Button onClick={() => setChoice("Approved")}>Approve claim</Button>
            )}
            <Button secondary onClick={() => setChoice("Rejected")}>
              Reject claim
            </Button>
          </div>
        ))}
    </>
  );
}
export default function App() {
  const [account, setAccount] = useState<Account | null>();
  const activeAccount = useRef<string | undefined>(undefined);
  const accountId = account?.id;
  const reports = useAccountList(accountId, listItems);
  const claims = useAccountList(accountId, listClaims, 30_000);
  const [lastReport, setLastReport] = useState<Item>();
  const signOutAction = useAction();
  const [route, setRoute] = useState<Route>(start);
  const notifications = useAccountList(accountId, listNotifications, 15_000);
  const notificationAction = useAction();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const draft = useRef(new Map<string, ClaimDetails>());
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    window.history.replaceState({ lostLink: start, depth: 0 }, "");
    const onPop = (event: PopStateEvent) => setRoute(event.state?.lostLink ?? start);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (route.screen !== "login") main.current?.focus({ preventScroll: true });
  }, [route]);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_, session) => {
      const next = accountFrom(session?.user);
      if (activeAccount.current !== next?.id) {
        activeAccount.current = next?.id;
        draft.current.clear();
        reports.reset();
        claims.reset();
        setLastReport(undefined);
        notifications.reset();
        notificationAction.clearError();
        setConfirmSignOut(false);
      }
      setAccount(next ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (accountId && route.screen === "login") go({ screen: "home" }, true);
  }, [accountId, route.screen]);
  function go(target: Route, replace = false) {
    const path =
      window.location.pathname +
      window.location.search +
      (target.screen === "login"
        ? ""
        : `#${target.screen}${target.id ? `/${encodeURIComponent(target.id)}` : ""}`);
    const depth = window.history.state?.depth ?? 0;
    if (replace) window.history.replaceState({ lostLink: target, depth }, "", path);
    else window.history.pushState({ lostLink: target, depth: depth + 1 }, "", path);
    setRoute(target);
  }
  function back() {
    if (window.history.state?.depth > 0) window.history.back();
    else go({ screen: "home" }, true);
  }
  if (account === undefined)
    return (
      <main className="content" role="status">
        Loading LostLink…
      </main>
    );
  if (!account) return <Login />;
  if (route.screen === "login")
    return (
      <main className="content" role="status">
        Opening dashboard…
      </main>
    );
  const item =
    reports.state.status === "ready"
      ? reports.state.rows.find((item) => item.id === route.id)
      : undefined;
  const claimed =
    !!item &&
    claims.state.status === "ready" &&
    claims.state.rows.some((claim) => claim.itemId === item.id);
  const canClaim =
    item?.type === "Found" && item.status === "Active" && item.owner !== account.id && !claimed;
  const view = (id: string) => go({ screen: "detail", id });
  const mine = notifications.state.status === "ready" ? notifications.state.rows : undefined;
  const unread = mine?.filter((alert) => !alert.read).length;
  const markRead = (id?: string) =>
    void notificationAction.run(async () => {
      await readNotifications(account.id, id);
      if (activeAccount.current === account.id) notifications.retry();
    });
  const confirmation = route.screen === "report-done" || route.screen === "claim-done";
  const mainNav = nav.some(([screen]) => screen === route.screen);
  function signOut() {
    void signOutAction.run(async () => {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw Error("Could not sign out. Please try again.");
      go(start, true);
    });
  }
  const done = (id: string, claim: boolean) => {
    notifications.retry();
    if (claim && item) draft.current.delete(item.id);
    go({ screen: claim ? "claim-done" : "report-done", id }, true);
  };
  let content: ReactNode;
  switch (route.screen) {
    case "home":
      content = (
        <Home account={account} reports={reports.state} retry={reports.retry} go={go} view={view} />
      );
      break;
    case "report":
      content = (
        <section className="stack report-choice">
          <p className="muted">Choose the type of report you want to submit.</p>
          <button className="quick" onClick={() => go({ screen: "lost" })}>
            <span className="tile"><Icon name="search" /></span>
            <strong>Report Lost Item</strong>
            <small>I lost something on campus.</small>
          </button>
          <button className="quick" onClick={() => go({ screen: "found" })}>
            <span className="tile"><Icon name="bag" /></span>
            <strong>Report Found Item</strong>
            <small>I found an item and want to return it.</small>
          </button>
        </section>
      );
      break;
    case "discover":
      content =
        reports.state.status === "ready" ? (
          <Discover showAll={route.tab === 1} items={reports.state.rows} initialQuery={route.query} view={view} />
        ) : (
          <ListFeedback state={reports.state} retry={reports.retry} label="reports" />
        );
      break;
    case "lost":
    case "found":
      content = (
        <ReportForm
          lost={route.screen === "lost"}
          onDone={(report) => {
            if (activeAccount.current !== report.owner) return;
            setLastReport(report);
            reports.update((rows) =>
              [report, ...rows.filter((row) => row.id !== report.id)].sort((a, b) =>
                b.date.localeCompare(a.date),
              ),
            );
            done(report.id, false);
          }}
          back={back}
        />
      );
      break;
    case "detail":
      content =
        reports.state.status !== "ready" ? (
          <ListFeedback state={reports.state} retry={reports.retry} label="reports" />
        ) : (
          item && <Detail item={item} canClaim={canClaim} claimed={claimed} go={go} />
        );
      break;
    case "claim":
      content = item && canClaim && (
        <ClaimForm
          item={item}
          draft={draft.current.get(item.id)}
          next={(details) => {
            draft.current.set(item.id, details);
            go({ screen: "verify", id: item.id });
          }}
          cancel={() => {
            draft.current.delete(item.id);
            go({ screen: "detail", id: item.id }, true);
          }}
        />
      );
      break;
    case "verify": {
      const details = item && draft.current.get(item.id);
      content = item && canClaim && details && (
        <Verify
          item={item}
          draft={details}
          done={(claim) => {
            if (activeAccount.current !== claim.owner) return;
            claims.update((rows) => [claim, ...rows.filter((row) => row.id !== claim.id)]);
            done(claim.id, true);
          }}
          back={back}
        />
      );
      break;
    }
    case "claim-done":
    case "report-done":
      content = (
        <Confirmation
          id={route.id}
          claim={route.screen === "claim-done"}
          item={lastReport?.id === route.id ? lastReport : item}
          go={go}
        />
      );
      break;
    case "reports":
      content = (
        <Reports
          initial={route.tab ?? 0}
          account={account}
          claims={claims.state}
          items={reports.state}
          retryReports={reports.retry}
          retryClaims={claims.retry}
          go={go}
          view={view}
        />
      );
      break;
    case "claim-review":
      content = route.id && (
        <ReviewClaim
          key={`${account.id}:${route.id}`}
          owner={account.id}
          id={route.id}
          onDecision={(reportId, decision) => {
            if (activeAccount.current === account.id && decision === "Approved")
              reports.update((rows) =>
                rows.map((row) => (row.id === reportId ? { ...row, status: "Resolved" } : row)),
              );
          }}
        />
      );
      break;
    case "alerts":
      content = (
        <>
          <div className="between">
            <div>
              <h2>Recent updates</h2>
              {unread !== undefined && <p className="muted">{unread} unread notifications</p>}
            </div>
            {!!unread && (
              <button
                className="text-button"
                onClick={() => markRead()}
                disabled={notificationAction.busy}
              >
                Mark all read
              </button>
            )}
          </div>
          <ErrorMessage error={notificationAction.error} />
          {!mine ? (
            <ListFeedback
              state={notifications.state}
              retry={notifications.retry}
              label="notifications"
            />
          ) : mine.length ? (
            mine.map((alert) => (
              <article key={alert.id} className={`panel stack ${alert.read ? "" : "mint"}`}>
                <h2>
                  <Icon name="bell" />
                  {alert.title}
                </h2>
                <p className="muted">{alert.message}</p>
                <div className="between">
                  <button
                    className="text-button"
                    onClick={() => {
                      if (!alert.read) markRead(alert.id);
                      if (alert.reviewId) go({ screen: "claim-review", id: alert.reviewId });
                      else view(alert.itemId);
                    }}
                  >
                    {alert.reviewId ? "Review Claim →" : "View Item →"}
                  </button>
                  {!alert.read && (
                    <button
                      className="text-button"
                      onClick={() => markRead(alert.id)}
                      disabled={notificationAction.busy}
                    >
                      Mark as Read
                    </button>
                  )}
                </div>
              </article>
            ))
          ) : (
            <div className="empty">
              <Icon name="bell" />
              <h2>No notifications yet</h2>
              <p>Updates on your reports and claims will appear here.</p>
            </div>
          )}
        </>
      );
      break;
    case "account":
      content = (
        <Panel title={account.name} icon="user">
          <p className="muted">{account.email}</p>
          <ErrorMessage error={signOutAction.error} />
          {confirmSignOut ? (
            <>
              <Notice icon="user">Sign out of LostLink?</Notice>
              <div className="two">
                <Button busy={signOutAction.busy} onClick={signOut}>
                  Sign Out
                </Button>
                <Button secondary onClick={() => setConfirmSignOut(false)}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <Button secondary onClick={() => setConfirmSignOut(true)}>
              Sign Out
            </Button>
          )}
        </Panel>
      );
      break;
  }
  return (
    <div className="app-shell">
      {!confirmation && (
        <header
          className={`app-header ${route.screen === "lost" || route.screen === "found" ? "report-header" : ""}`}
        >
          <div className="header-inner">
            {route.screen === "home" ? (
              <Brand />
            ) : (
              <div className="page-heading">
                {!mainNav && (
                  <button className="icon-button" onClick={back} aria-label="Go back">
                    <Icon name="arrow" />
                  </button>
                )}
                <h1>{titles[route.screen]}</h1>
              </div>
            )}
            {mainNav && (
              <div className="header-actions">
                <button
                  className="icon-button"
                  onClick={() => go({ screen: "alerts" })}
                  aria-label={unread ? "Notifications, unread" : "Notifications"}
                >
                  <Icon name="bell" />
                  {!!unread && <i />}
                </button>
              </div>
            )}
          </div>
        </header>
      )}
      <main
        ref={main}
        tabIndex={-1}
        key={`${route.screen}:${route.id ?? ""}:${route.tab ?? ""}:${route.query ?? ""}`}
        className={`content stack ${confirmation ? "confirm-content" : ""} ${mainNav ? "" : "narrow"}`}
      >
        {content || (
          <div className="empty stack">
            <h2>This step isn’t available</h2>
            <p>Return to the item or browse other reports.</p>
            <Button onClick={() => (item ? view(item.id) : go({ screen: "discover" }))}>
              {item ? "Back to Item" : "Discover Items"}
            </Button>
          </div>
        )}
      </main>
      {mainNav && (
        <nav className="bottom-nav" aria-label="Main navigation">
          <div>
            {nav.map(([screen, label, icon]) => (
              <button
                key={screen}
                aria-current={route.screen === screen ? "page" : undefined}
                onClick={() => {
                  if (screen !== route.screen) {
                    setConfirmSignOut(false);
                    go({ screen });
                  }
                }}
              >
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
