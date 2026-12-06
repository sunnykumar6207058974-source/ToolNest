"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export function usePrivateSave(owner?: string) {
  const [message, setMessage] = useState("");
  async function save(blob: Blob, name: string) {
    if (!owner) return;
    try {
      await apiFetch("/api/files?" + new URLSearchParams({ name, owner }), { method: "POST", body: blob });
      setMessage(name + " saved privately to your dashboard.");
    } catch (error) {
      setMessage(name + " could not be saved. Download your local copy. " + (error instanceof Error ? error.message : ""));
    }
  }
  return {save, message};
}

export function PrivateFiles() {
  const [files, setFiles] = useState<{id:string; name:string}[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    apiFetch<{files:typeof files}>("/api/files").then(data => {
      if (active) setFiles(data.files);
    }).catch(() => { if (active) setError("Could not load private files."); });
    return () => { active = false; };
  }, []);
  async function remove(id:string) {
    try {
      await apiFetch("/api/files/" + id, {method:"DELETE"});
      setFiles(current => current.filter(file => file.id !== id));
    } catch { setError("Could not delete the file."); }
  }
  return <section className="space-y-3 rounded-xl border p-5"><h2 className="font-serif text-2xl">My private files</h2>
    <p>Your saved image and PDF results are available here when you sign in again.</p>
    {error && <p role="alert">{error}</p>}
    {files.map(file => <div key={file.id} className="flex flex-wrap items-center gap-4">
      { /\.(png|jpe?g|webp)$/i.test(file.name) && <Image unoptimized width={64} height={64} className="h-16 w-16 object-contain" alt="" src={"/api/files/" + file.id + "?preview=1"} />}
      <a className="break-all underline" href={"/api/files/" + file.id} download={file.name}>{file.name}</a>
      <button onClick={() => remove(file.id)} aria-label={"Delete " + file.name}>Delete</button>
    </div>)}
  </section>;
}
