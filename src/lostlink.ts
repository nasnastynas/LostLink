import type { IconName } from "./Icon";

export const categories = [
  "Personal Items",
  "Electronics",
  "Documents / Cards",
  "Bags",
  "Bottles & Containers",
  "Others",
];
export const locations = [
  "UNIMAS Library",
  "Faculty Building",
  "Student Cafeteria",
  "Residential College",
  "Bus Stop",
  "Sports Centre",
  "Hospital Prima UNIMAS",
];
export type Item = {
  id: string;
  name: string;
  location: string;
  date: string;
  category: string;
  kind: IconName;
  description: string;
  type: "Lost" | "Found";
  owner: string;
  status: "Active" | "Resolved";
  createdAt: string;
  photo?: string;
  colour?: string;
};
export type Claim = {
  id: string;
  itemId: string;
  owner: string;
  date: string;
  status: "Claim Pending" | "Approved" | "Rejected";
};
export type ClaimDetails = { reason: string; features: string; contact: string };
export type Verification = { proof: string; photo?: File };
export type Report = Omit<Item, "id" | "kind" | "photo" | "status" | "createdAt" | "owner"> & {
  photo?: File;
};
export type Account = { id: string; name: string; email: string };
export const formatDate = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
