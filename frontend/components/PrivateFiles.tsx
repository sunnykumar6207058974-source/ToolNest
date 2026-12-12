"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { API_BASE, ApiError, apiFetch } from "@/lib/api";

export function usePrivateSave(owner?: string) {
  const [message, setMessage] = useState("");
  const latestSave = useRef(0);
  async function save(blob: Blob, name: string) {
    if (!owner) return;
    const request = ++latestSave.current;
    setMessage("Saving " + name + " privately…");
    try {
      await apiFetch("/api/files?" + new URLSearchParams({ name, owner }), { method: "POST", body: blob });
      if (request !== latestSave.current) return;
      setMessage(name + " saved privately to your dashboard.");
      return true;
    } catch (error) {
      if (request !== latestSave.current) return;
      const detail =
        error instanceof ApiError && error.status === 413
          ? "File is larger than the server upload limit; download your local copy."
          : error instanceof Error
            ? error.message
            : "";
      setMessage(name + " could not be saved. Download your local copy. " + detail);
    }
  }
  return { save, message };
}

export function PrivateFiles() {
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    apiFetch<{ files: typeof files }>("/api/files")
      .then((data) => {
        if (active) setFiles(data.files);
      })
      .catch(() => {
        if (active) setError("Could not load private files.");
      });
    return () => {
      active = false;
    };
  }, []);
  async function remove(id: string) {
    try {
      await apiFetch("/api/files/" + id, { method: "DELETE" });
      setFiles((current) => current.filter((file) => file.id !== id));
    } catch {
      setError("Could not delete the file.");
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6">
      <h2 className="font-serif text-2xl text-[#0A0908]">My private files</h2>
      <p className="text-sm text-[#57524B]">
        Your saved image and PDF results are available here when you sign in again.
      </p>
      {error && (
        <p role="alert" className="text-sm text-[#9C1F12]">
          {error}
        </p>
      )}
      {files.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#B3AFA4]/65 bg-[#F4F4EF] px-4 py-4 text-xs text-[#57524B]">
          No saved files yet. Process a PDF or image while signed in to save it here.
        </p>
      ) : (
        <div className="space-y-2.5">
          {files.map((file) => (
            <div
              key={file.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#B3AFA4]/45 bg-[#F4F4EF] p-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                {/\.(png|jpe?g|webp)$/i.test(file.name) && (
                  <Image
                    unoptimized
                    width={64}
                    height={64}
                    className="h-14 w-14 shrink-0 rounded border border-[#B3AFA4]/50 bg-white object-contain"
                    alt=""
                    src={`${API_BASE}/api/files/${file.id}?preview=1`}
                  />
                )}
                <a
                  className="break-all text-sm font-medium text-[#0A0908] underline decoration-[#A56041] underline-offset-4 hover:text-[#614035]"
                  href={`${API_BASE}/api/files/${file.id}`}
                  download={file.name}
                >
                  {file.name}
                </a>
              </div>
              <button
                type="button"
                onClick={() => remove(file.id)}
                aria-label={"Delete " + file.name}
                className="rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-3 py-1 text-xs font-medium text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:text-[#9C1F12]"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
