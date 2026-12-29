import { createClient, type User } from "@supabase/supabase-js";
import { projectId, publicAnonKey } from "../utils/supabase/info";
import type { IconName } from "./Icon";
import {
  categories,
  type Account,
  type Claim,
  type ClaimDetails,
  type Item,
  type Report,
  type Verification,
} from "./lostlink";

export const supabase = createClient(
  `https://${projectId}.supabase.co`,
  publicAnonKey,
);
const campus = /^[^@\s]+@(?:[a-z0-9-]+\.)*unimas\.my$/i;
const images = "lostlink-report-images";
const evidence = "lostlink-claim-evidence";
const reportFields =
  "id,user_id,item_name,description,category,location,item_date,report_type,image_url,colour,status,created_at";
const claimFields = "id,report_id,claimant_user_id,created_at,status";
const kinds: IconName[] = ["wallet", "file", "card", "bag", "bottle", "tag"];
type ReportRow = {
  id: string;
  user_id: string;
  item_name: string;
  description: string;
  category: string;
  location: string;
  item_date: string;
  report_type: Item["type"];
  image_url: string | null;
  colour: string | null;
  status: Item["status"];
  created_at: string;
};
type ClaimRow = {
  id: string;
  report_id: string;
  claimant_user_id: string;
  created_at: string;
  status: Claim["status"];
};
export function accountFrom(user?: User): Account | undefined {
  if (!user?.email || !user.email_confirmed_at || !campus.test(user.email))
    return;
  const display = user.user_metadata?.full_name;
  const name =
    (typeof display === "string" && display.trim().slice(0, 80)) ||
    user.email.split("@")[0].split(/[._-]/)[0] ||
    "Student";
  return {
    id: user.id,
    email: user.email,
    name: name[0].toUpperCase() + name.slice(1),
  };
}
function logFailure(
  operation: string,
  error: { message: string; code?: string; status?: number },
  status = error.status,
) {
  // Never log credentials, response payloads, or ownership evidence.
  console.error(`[LostLink] Supabase ${operation}`, {
    code: error.code,
    status,
    message: error.message,
  });
}
function queryFailure(
  operation: string,
  label: string,
  error: { message: string; code?: string },
  status: number,
): never {
  logFailure(operation, error, status);
  throw Error(
    error.code === "PGRST205" || error.code === "42P01"
      ? `${label} The LostLink database migration is missing from this project.`
      : label,
  );
}
async function requireSession(owner: string) {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error) logFailure("auth.getSession", error);
  if (
    error ||
    !session?.access_token ||
    accountFrom(session.user)?.id !== owner
  ) {
    throw Error("No active LostLink session. Please sign in again.");
  }
  // The SDK uses this session's access token in the Authorization header.
}
export async function signIn(
  email: string,
  password: string,
  create: boolean,
  fullName = "",
) {
  if (!campus.test(email)) throw Error("Enter a valid UNIMAS email address.");
  if (create) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: window.location.origin + window.location.pathname,
      },
    });
    if (error) {
      logFailure("auth.signUp", error);
      throw Error(
        "Could not create your account. Check your details or try signing in.",
      );
    }
    // Supabase only returns a session immediately when the project allows it.
    if (!data.session)
      return "Check your university inbox for a confirmation link before signing in.";
    if (!accountFrom(data.session.user))
      throw Error("A confirmed UNIMAS email address is required.");
    return;
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    logFailure("auth.signInWithPassword", error);
    throw Error(
      error.code === "email_not_confirmed"
        ? "Confirm your university email before signing in."
        : "Could not sign in. Check your email and password and try again.",
    );
  }
  if (!data.session || !accountFrom(data.session.user)) {
    await supabase.auth.signOut({ scope: "local" });
    throw Error("A confirmed UNIMAS email address is required.");
  }
}
function toItem(row: ReportRow, photo?: string): Item {
  return {
    id: row.id,
    owner: row.user_id,
    name: row.item_name,
    description: row.description,
    category: row.category,
    kind: kinds[categories.indexOf(row.category)] ?? "tag",
    location: row.location,
    date: row.item_date,
    type: row.report_type,
    status: row.status,
    createdAt: row.created_at,
    colour: row.colour ?? undefined,
    photo,
  };
}
function toClaim(row: ClaimRow): Claim {
  return {
    id: row.id,
    itemId: row.report_id,
    owner: row.claimant_user_id,
    date: row.created_at.slice(0, 10),
    status: row.status,
  };
}
export async function listItems(owner: string): Promise<Item[]> {
  await requireSession(owner);
  const result: Item[] = [];
  const size = 100;
  for (let offset = 0; ; offset += size) {
    const { data, error, status } = await supabase
      .from("lostlink_reports")
      .select(reportFields)
      .order("item_date", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + size - 1)
      .returns<ReportRow[]>();
    if (error)
      queryFailure(
        "lostlink_reports.select",
        "Could not load the campus reports.",
        error,
        status,
      );
    const paths = [
      ...new Set(data.flatMap((row) => (row.image_url ? [row.image_url] : []))),
    ];
    const urls = new Map<string, string>();
    if (paths.length) {
      const { data: signed, error: photoError } = await supabase.storage
        .from(images)
        .createSignedUrls(paths, 3600);
      if (photoError) logFailure("storage.reportImages.sign", photoError);
      for (const entry of signed ?? [])
        if (entry.path && entry.signedUrl)
          urls.set(entry.path, entry.signedUrl);
    }
    result.push(
      ...data.map((row) =>
        toItem(row, row.image_url ? urls.get(row.image_url) : undefined),
      ),
    );
    if (data.length < size) return result;
  }
}
export async function listClaims(owner: string): Promise<Claim[]> {
  await requireSession(owner);
  const result: Claim[] = [];
  const size = 100;
  for (let offset = 0; ; offset += size) {
    const { data, error, status } = await supabase
      .from("lostlink_claims")
      .select(claimFields)
      .eq("claimant_user_id", owner)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + size - 1)
      .returns<ClaimRow[]>();
    if (error)
      queryFailure(
        "lostlink_claims.select",
        "Could not load your claims.",
        error,
        status,
      );
    result.push(...data.map(toClaim));
    if (data.length < size) return result;
  }
}
export type Notification = {
  id: string;
  itemId: string;
  reviewId?: string;
  title: string;
  message: string;
  read: boolean;
};
const notificationTitles = {
  report_submitted: "Report submitted",
  claim_submitted: "Claim awaiting review",
  claim_received: "Ownership claim received",
  claim_approved: "Claim approved",
  claim_rejected: "Claim rejected",
};
type NotificationRow = {
  id: string;
  report_id: string;
  kind: keyof typeof notificationTitles;
  claim_id: string | null;
  message: string;
  read_at: string | null;
};
export async function listNotifications(
  owner: string,
): Promise<Notification[]> {
  await requireSession(owner);
  const result: Notification[] = [];
  const size = 100;
  for (let offset = 0; ; offset += size) {
    const { data, error, status } = await supabase
      .from("lostlink_notifications")
      .select("id,report_id,claim_id,kind,message,read_at")
      .eq("recipient_id", owner)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + size - 1)
      .returns<NotificationRow[]>();
    if (error)
      queryFailure(
        "lostlink_notifications.select",
        "Could not load your notifications.",
        error,
        status,
      );
    result.push(
      ...data.map((row) => ({
        id: row.id,
        itemId: row.report_id,
        reviewId:
          row.kind === "claim_received"
            ? (row.claim_id ?? undefined)
            : undefined,
        title: notificationTitles[row.kind],
        message: row.message,
        read: row.read_at !== null,
      })),
    );
    if (data.length < size) return result;
  }
}
export async function readNotifications(owner: string, id?: string) {
  await requireSession(owner);
  const query = supabase
    .from("lostlink_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", owner)
    .is("read_at", null);
  const { error, status } = await (id ? query.eq("id", id) : query);
  if (error)
    queryFailure(
      "lostlink_notifications.update",
      "Could not mark your notifications as read.",
      error,
      status,
    );
}
export type ClaimReview = {
  id: string;
  report_id: string;
  status: Claim["status"];
  reason: string;
  features: string;
  contact: string;
  ownership_verification_details: string;
  supporting_evidence: string | null;
  report: { item_name: string; status: Item["status"] };
  evidenceUrl?: string;
  evidenceError?: string;
};
export async function loadClaimReview(
  owner: string,
  id: string,
): Promise<ClaimReview> {
  await requireSession(owner);
  const { data, error, status } = await supabase
    .from("lostlink_claims")
    .select(
      "id,report_id,status,reason,features,contact,ownership_verification_details,supporting_evidence,report:lostlink_reports!inner(item_name,status)",
    )
    .eq("id", id)
    .eq("report.user_id", owner)
    .eq("report.report_type", "Found")
    .maybeSingle<ClaimReview>();
  if (error)
    queryFailure(
      "lostlink_claims.review",
      "Could not load this ownership claim.",
      error,
      status,
    );
  if (!data) throw Error("This claim is not available to this account.");
  if (!data.supporting_evidence) return data;
  const signed = await supabase.storage
    .from(evidence)
    .createSignedUrl(data.supporting_evidence, 300);
  if (signed.error) {
    logFailure("storage.claimEvidence.sign", signed.error);
    return {
      ...data,
      evidenceError:
        "Could not open the supporting evidence. Reload the claim to try again.",
    };
  }
  return { ...data, evidenceUrl: signed.data.signedUrl };
}
export async function decideClaim(
  owner: string,
  id: string,
  decision: "Approved" | "Rejected",
) {
  await requireSession(owner);
  const { error, status } = await supabase.rpc("lostlink_decide_claim", {
    p_claim_id: id,
    p_decision: decision,
  });
  if (error)
    queryFailure(
      "lostlink_decide_claim",
      error.code === "55000" ? error.message : "Could not save the decision.",
      error,
      status,
    );
}
async function upload(bucket: string, file?: File) {
  if (!file) return null;
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5_000_000)
    throw Error("Choose a JPG or PNG image no larger than 5 MB.");
  const { data, error } = await supabase.auth.getUser();
  const account = accountFrom(data.user ?? undefined);
  if (error || !account) throw Error("Sign in again before uploading a photo.");
  const path = `${account.id}/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : "jpg"}`;
  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type });
  if (uploadError) throw Error("Could not upload the photo. Please try again.");
  return path;
}
export async function submitReport(report: Report): Promise<Item> {
  const path = await upload(images, report.photo);
  const { data, error, status } = await supabase
    .from("lostlink_reports")
    .insert({
      item_name: report.name,
      description: report.description,
      category: report.category,
      location: report.location,
      item_date: report.date,
      report_type: report.type,
      colour: report.colour,
      image_url: path,
    })
    .select(reportFields)
    .single<ReportRow>();
  if (error) {
    if (path) await supabase.storage.from(images).remove([path]);
    queryFailure(
      "lostlink_reports.insert",
      "Could not submit the report. Check your details and try again.",
      error,
      status,
    );
  }
  const signed = path
    ? await supabase.storage.from(images).createSignedUrl(path, 3600)
    : undefined;
  return toItem(data, signed?.data?.signedUrl);
}
export async function submitClaim(
  item: Item,
  details: ClaimDetails,
  verification: Verification,
): Promise<Claim> {
  if (!verification.proof.trim())
    throw Error("Enter a detail that verifies your ownership.");
  const path = await upload(evidence, verification.photo);
  const { data, error, status } = await supabase
    .from("lostlink_claims")
    .insert({
      report_id: item.id,
      ...details,
      ownership_verification_details: verification.proof,
      supporting_evidence: path,
    })
    .select(claimFields)
    .single<ClaimRow>();
  if (error) {
    if (path) await supabase.storage.from(evidence).remove([path]);
    queryFailure(
      "lostlink_claims.insert",
      error.code === "23505"
        ? "You already submitted a claim for this item."
        : "Could not submit the claim. Check that the item is still available and try again.",
      error,
      status,
    );
  }
  return toClaim(data);
}
