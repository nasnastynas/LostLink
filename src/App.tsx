import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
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
  ["account", "Logout", "user"],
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
const fieldValue = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim();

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
function Field({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: IconName;
  children: ReactNode;
}) {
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
function Panel({
  title,
  icon,
  children,
}: {
  title: string;
  icon: IconName;
  children: ReactNode;
}) {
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
function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function Notice({
  children,
  icon = "shield",
}: {
  children: ReactNode;
  icon?: IconName;
}) {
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
        failure instanceof Error
          ? failure.message
          : "Something went wrong. Please try again.",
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
    <main className="access">
      <form
        key={String(create)}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setMessage(undefined);
          void action.run(async () => {
            setMessage(
              await signIn(
                fieldValue(data, "email"),
                String(data.get("password")),
                create,
                fieldValue(data, "fullName"),
              ),
            );
          });
        }}
      >
        <h1>LostLink</h1>
        <p>UNIMAS Lost &amp; Found Community</p>
        {create && (
          <input
            name="fullName"
            required
            pattern=".*\S.*"
            maxLength={80}
            autoComplete="name"
            placeholder="Full name"
            aria-label="Full name"
          />
        )}
        <input
          type="email"
          name="email"
          autoComplete="email"
          required
          placeholder="UNIMAS email"
          aria-label="UNIMAS email"
        />
        <div className="passbox">
          <input
            type={visible ? "text" : "password"}
            name="password"
            required
            minLength={8}
            placeholder={
              create ? "Password (at least 8 characters)" : "Password"
            }
            aria-label="Password"
            autoComplete={create ? "new-password" : "current-password"}
          />
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-pressed={visible}
            aria-label={visible ? "Hide password" : "Show password"}
          >
            <Icon name="eye" />
          </button>
        </div>
        <ErrorMessage error={action.error} />
        <button className="solid" type="submit" disabled={action.busy}>
          {action.busy ? "Please wait…" : create ? "Create Account" : "Login"}
        </button>
        <div className="switch">
          <button
            type="button"
            disabled={action.busy}
            onClick={() => {
              setCreate(!create);
              setVisible(false);
              action.clearError();
              setMessage(undefined);
            }}
          >
            {create
              ? "Already have an account? Login"
              : "Don't have an account? Register"}
          </button>
        </div>
        <small>Your session is saved on this device.</small>
        {message && <p role="status">{message}</p>}
      </form>
    </main>
  );
}

function Feed({
  rows,
  account,
  view,
}: {
  rows: Item[];
  account: Account;
  view: (id: string) => void;
}) {
  return (
    <div className="feed">
      {rows.map((item) => (
        <button className="listing" key={item.id} onClick={() => view(item.id)}>
          {item.photo && <img src={item.photo} alt="" loading="lazy" />}
          <span className="info">
            <span className="pair">
              <b className={item.type}>{item.type}</b>
              <time>{item.date}</time>
            </span>
            <strong>{item.name}</strong>
            <span>Category: {item.category}</span>
            <span>Location: {item.location}</span>
            <small>
              Reported by:{" "}
              {item.owner === account.id ? account.name : "UNIMAS member"}
              {item.status !== "Active" && " · " + item.status}
            </small>
          </span>
        </button>
      ))}
    </div>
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
  return (
    <>
      <section className="welcome">
        <h2>Lost something? Found something?</h2>
        <p>Help the UNIMAS community reunite lost items with their owners.</p>
        <button className="solid" onClick={() => go({ screen: "report" })}>
          ＋ Submit a Report
        </button>
      </section>
      <div className="pair recent">
        <h2>Recent Reports</h2>
        <button onClick={() => go({ screen: "discover" })}>See all</button>
      </div>
      {reports.status === "ready" ? (
        reports.rows.length ? (
          <Feed
            rows={[...reports.rows]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 5)}
            account={account}
            view={view}
          />
        ) : (
          <p>No reports yet.</p>
        )
      ) : (
        <ListFeedback state={reports} retry={retry} label="reports" />
      )}
    </>
  );
}

const initialFilters = {
  query: "",
  category: "",
  location: "",
  date: "",
  status: "",
};
function Discover({
  items,
  account,
  initialQuery = "",
  view,
}: {
  items: Item[];
  account: Account;
  initialQuery?: string;
  view: (id: string) => void;
}) {
  const [filters, set] = useState({ ...initialFilters, query: initialQuery });
  const [open, toggle] = useState(false);
  const { query, category, location, date, status } = filters;
  const shown = items.filter(
    (i) =>
      (!status || status === i.type) &&
      (!category || category === i.category) &&
      (!location || location === i.location) &&
      (!date || date === i.date) &&
      [i.name, i.description, i.category, i.location, i.colour]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="passbox">
        <input
          aria-label="Search items"
          type="search"
          placeholder="Search reports"
          value={query}
          onChange={(e) => set({ ...filters, query: e.target.value })}
        />
        <button
          aria-label="Filters"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          <Icon name="filter" />
        </button>
      </div>
      {open && (
        <div className="stack mt-4">
          <Select
            label="Category"
            empty="All categories"
            options={categories}
            value={category}
            onChange={(category) => set({ ...filters, category })}
          />
          <Select
            label="Location"
            empty="All locations"
            options={locations}
            value={location}
            onChange={(location) => set({ ...filters, location })}
          />
          <Field label="Date">
            <input
              type="date"
              value={date}
              onChange={(e) => set({ ...filters, date: e.target.value })}
            />
          </Field>
          <Select
            label="Report Type"
            empty="All types"
            options={["Lost", "Found"]}
            value={status}
            onChange={(status) => set({ ...filters, status })}
          />
          <button onClick={() => set(initialFilters)}>Clear All</button>
          <button className="solid" onClick={() => toggle(false)}>
            Apply
          </button>
        </div>
      )}
      <div className="pair count">
        <p role="status">
          {shown.length} report{shown.length !== 1 ? "s" : ""} found
        </p>
        {(category || location || date || status) && (
          <button onClick={() => set(initialFilters)}>Clear filters</button>
        )}
      </div>
      <Feed rows={shown} account={account} view={view} />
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
          {item.status === "Resolved"
            ? "Resolved"
            : item.type === "Found"
              ? "Available"
              : "Lost"}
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
            <small>
              {item.type === "Lost" ? "Last known location" : "Found at"}
            </small>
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
              Private contents are hidden. You’ll verify ownership during the
              claim process.
            </Notice>
            <Button
              icon="shield"
              onClick={() => go({ screen: "claim", id: item.id })}
            >
              Claim This Item
            </Button>
          </>
        )}
        {claimed && (
          <Notice icon="clock">
            You’ve already submitted a claim for this item. Check My Reports for
            its status.
          </Notice>
        )}
      </div>
    </>
  );
}
function Upload({
  file,
  onChange,
  simple,
}: {
  simple?: boolean;
  file?: File;
  onChange: (file?: File) => void;
}) {
  const [error, setError] = useState("");
  return (
    <div className="stack upload-area">
      <label className={simple ? "gallery" : "upload"}>
        <input
          type="file"
          accept="image/jpeg,image/png"
          aria-label="Upload a photo"
          onChange={(event) => {
            const next = event.target.files?.[0];
            if (!next) return;
            if (
              !["image/jpeg", "image/png"].includes(next.type) ||
              next.size > 5_000_000
            ) {
              setError("Choose a JPG or PNG image no larger than 5 MB.");
              event.target.value = "";
              return;
            }
            setError("");
            onChange(next);
            event.target.value = "";
          }}
        />
        {simple ? (
          "Choose Image from Gallery"
        ) : (
          <>
            <Icon name="upload" />
            <strong>{file?.name ?? "Upload a photo"}</strong>
            <small>JPG or PNG · Optional · Up to 5 MB</small>
          </>
        )}
      </label>
      {simple && <small>{file?.name || "No image selected."}</small>}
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
  const [type, choose] = useState<Item["type"]>(lost ? "Lost" : "Found");
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuching",
  }).format(new Date());
  const [date, setDate] = useState(today);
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
    <form className="submission" onSubmit={submit}>
      <fieldset>
        <legend>Report Type</legend>
        <div>
          {(["Lost", "Found"] as const).map((t) => (
            <button
              type="button"
              key={t}
              aria-pressed={type === t}
              className={t}
              onClick={() => choose(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Item Name">
        <input name="name" required maxLength={80} />
      </Field>
      <Select label="Category" name="category" empty="" options={categories} />
      <Select label="Location" name="location" empty="" options={locations} />
      <Field label="Date (YYYY-MM-DD)">
        <div className="date-box">
          <input
            type="date"
            name="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            max={today}
          />
          <output aria-hidden="true">{date || "YYYY-MM-DD"}</output>
        </div>
      </Field>
      <Field label="Description">
        <textarea name="description" required maxLength={1000} />
      </Field>
      <div>
        <strong>Item Image (optional)</strong>
        <Upload simple file={photo} onChange={setPhoto} />
      </div>
      <details>
        <summary>Colour (optional)</summary>
        <input name="colour" aria-label="Colour" maxLength={40} />
      </details>
      <ErrorMessage error={action.error} />
      <button type="submit" className="solid" disabled={action.busy}>
        {action.busy ? "Submitting report…" : "Submit Report"}
      </button>
      <button
        type="button"
        className="solid neutral"
        disabled={action.busy}
        onClick={back}
      >
        Cancel
      </button>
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
        <p>
          Your answers are private. Do not include passwords or government ID
          numbers.
        </p>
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
        void action.run(async () =>
          done(await submitClaim(item, draft, { proof, photo })),
        );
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
            Track the status of your {claim ? "claim" : "report"} from My
            Reports.
          </p>
        </div>
      </section>
      <div className="form-actions">
        <Button
          onClick={() =>
            go({
              screen: "reports",
              tab: claim ? 2 : item?.type === "Found" ? 1 : 0,
            })
          }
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
  const [active, setActive] = useState(initial === 2 ? 2 : 3);
  const claiming = active === 2;
  const rows =
    items.status === "ready"
      ? items.rows.filter(
          (i) =>
            i.owner === account.id &&
            (active === 3 || i.type === (active === 0 ? "Lost" : "Found")),
        )
      : [];
  return (
    <>
      <div className="pair mine">
        <p>
          {claiming
            ? "My Claims"
            : items.status === "ready"
              ? rows.length +
                " report" +
                (rows.length === 1 ? "" : "s") +
                " submitted by you"
              : ""}
        </p>
        <button onClick={() => setActive(claiming ? 3 : 2)}>
          {claiming ? "My Reports" : "My Claims"}
        </button>
      </div>
      {claiming ? (
        claims.status !== "ready" ? (
          <ListFeedback state={claims} label="claims" retry={retryClaims} />
        ) : claims.rows.length ? (
          claims.rows.map((c) => (
            <button
              key={c.id}
              className="listing info"
              onClick={() => view(c.itemId)}
            >
              <strong>
                {(items.status === "ready" &&
                  items.rows.find((i) => i.id === c.itemId)?.name) ||
                  "View item"}
              </strong>
              {c.status} · {c.date}
            </button>
          ))
        ) : (
          <p className="none">You have not submitted any claims yet.</p>
        )
      ) : items.status !== "ready" ? (
        <ListFeedback state={items} label="reports" retry={retryReports} />
      ) : (
        <>
          {items.rows.some((i) => i.owner === account.id) && (
            <div className="pair mine">
              {[3, 0, 1].map((n) => (
                <button
                  key={n}
                  aria-pressed={n === active}
                  onClick={() => setActive(n)}
                >
                  {n === 3 ? "All" : n === 0 ? "Lost" : "Found"}
                </button>
              ))}
            </div>
          )}
          {rows.length ? (
            <Feed rows={rows} account={account} view={view} />
          ) : (
            <p className="none">
              {active === 3
                ? "You have not submitted any reports yet."
                : "No matching reports."}
            </p>
          )}
        </>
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
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load this claim.",
          );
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
          <a
            className="text-button"
            href={claim.evidenceUrl}
            target="_blank"
            rel="noreferrer"
          >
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
              <Button onClick={() => setChoice("Approved")}>
                Approve claim
              </Button>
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
    const onPop = (event: PopStateEvent) =>
      setRoute(event.state?.lostLink ?? start);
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
    if (replace)
      window.history.replaceState({ lostLink: target, depth }, "", path);
    else
      window.history.pushState(
        { lostLink: target, depth: depth + 1 },
        "",
        path,
      );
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
    item?.type === "Found" &&
    item.status === "Active" &&
    item.owner !== account.id &&
    !claimed;
  const view = (id: string) => go({ screen: "detail", id });
  const mine =
    notifications.state.status === "ready"
      ? notifications.state.rows
      : undefined;
  const unread = mine?.filter((alert) => !alert.read).length;
  const markRead = (id?: string) =>
    void notificationAction.run(async () => {
      await readNotifications(account.id, id);
      if (activeAccount.current === account.id) notifications.retry();
    });
  const confirmation =
    route.screen === "report-done" || route.screen === "claim-done";
  const submitting = ["report", "lost", "found"].includes(route.screen);
  const mobile =
    submitting || ["home", "discover", "reports"].includes(route.screen);
  const mainNav =
    !submitting && nav.some(([screen]) => screen === route.screen);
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
        <Home
          account={account}
          reports={reports.state}
          retry={reports.retry}
          go={go}
          view={view}
        />
      );
      break;
    case "discover":
      content =
        reports.state.status === "ready" ? (
          <Discover
            account={account}
            items={reports.state.rows}
            initialQuery={route.query}
            view={view}
          />
        ) : (
          <ListFeedback
            state={reports.state}
            retry={reports.retry}
            label="reports"
          />
        );
      break;
    case "report":
    case "lost":
    case "found":
      content = (
        <ReportForm
          lost={route.screen !== "found"}
          onDone={(report) => {
            if (activeAccount.current !== report.owner) return;
            setLastReport(report);
            reports.update((rows) =>
              [report, ...rows.filter((row) => row.id !== report.id)].sort(
                (a, b) => b.date.localeCompare(a.date),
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
          <ListFeedback
            state={reports.state}
            retry={reports.retry}
            label="reports"
          />
        ) : (
          item && (
            <Detail item={item} canClaim={canClaim} claimed={claimed} go={go} />
          )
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
            claims.update((rows) => [
              claim,
              ...rows.filter((row) => row.id !== claim.id),
            ]);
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
          initial={route.tab ?? 3}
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
                rows.map((row) =>
                  row.id === reportId ? { ...row, status: "Resolved" } : row,
                ),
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
              {unread !== undefined && (
                <p className="muted">{unread} unread notifications</p>
              )}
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
              <article
                key={alert.id}
                className={`panel stack ${alert.read ? "" : "mint"}`}
              >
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
                      if (alert.reviewId)
                        go({ screen: "claim-review", id: alert.reviewId });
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
      {!confirmation && !mobile && (
        <header className="app-header">
          <div className="header-inner">
            <div className="page-heading">
              <button
                className="icon-button"
                onClick={back}
                aria-label="Go back"
              >
                <Icon name="arrow" />
              </button>
              <h1>{titles[route.screen]}</h1>
            </div>
          </div>
        </header>
      )}
      <main
        ref={main}
        tabIndex={-1}
        key={`${route.screen}:${route.id ?? ""}:${route.tab ?? ""}:${route.query ?? ""}`}
        className={
          mobile
            ? "mobile"
            : `content stack ${confirmation ? "confirm-content" : ""} ${mainNav ? "" : "narrow"}`
        }
      >
        {mobile && (
          <header className="mast">
            <h1>
              {submitting
                ? "Submit a Report"
                : route.screen === "home"
                  ? "Welcome, " + account.name.split(/\s+/)[0] + "!"
                  : route.screen === "discover"
                    ? "Browse Reports"
                    : "My Reports"}
            </h1>
            <p>UNIMAS Lost &amp; Found</p>
            {mainNav && (
              <button
                onClick={() => go({ screen: "alerts" })}
                aria-label={unread ? "Notifications, unread" : "Notifications"}
              >
                <Icon name="bell" />
                {!!unread && <i />}
              </button>
            )}
          </header>
        )}
        {content || (
          <div className="empty stack">
            <h2>This step isn’t available</h2>
            <p>Return to the item or browse other reports.</p>
            <Button
              onClick={() =>
                item ? view(item.id) : go({ screen: "discover" })
              }
            >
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
                    setConfirmSignOut(screen === "account");
                    go({ screen });
                  }
                }}
              >
                {screen === "account" ? (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M9 6H6a4 4 0 0 0 0 8h14m-5-5 5 5-5 5" />
                  </svg>
                ) : (
                  <Icon name={icon} />
                )}
                {label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
