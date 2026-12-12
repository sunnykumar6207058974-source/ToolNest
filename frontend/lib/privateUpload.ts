import { apiFetch } from "./api";

export const maxFileBytes = 100 * 1024 * 1024;
export const inlineBytes = 2 * 1024 * 1024;

type UploadGrant = { local: true } | {
  local?: false;
  id: string;
  mime: string;
  pathname: string;
  token: string;
};

export async function savePrivateFile(owner: string, name: string, blob: Blob, progress: (percent: number) => void) {
  if (!blob.size || blob.size > maxFileBytes) throw new Error("Choose a non-empty file up to 100 MB.");
  if (blob.size > inlineBytes) {
    const grant = await apiFetch<UploadGrant>("/api/files/uploads", {
      method: "POST", body: { name, size: blob.size, owner },
    });
    if (!grant.local) {
      const { put } = await import("@vercel/blob/client");
      await put(grant.pathname, blob, {
        access: "private", token: grant.token, contentType: grant.mime,
        multipart: blob.size > 8 * 1024 * 1024,
        onUploadProgress: ({ percentage }) => progress(Math.floor(percentage)),
      });
      return apiFetch<{ id: string }>("/api/files/uploads/" + grant.id + "/complete", { method: "POST" });
    }
  }
  return apiFetch<{ id: string }>("/api/files?" + new URLSearchParams({ owner, name }), {
    method: "POST", body: blob,
  });
}
