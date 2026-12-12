"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckoutTerms } from "./CheckoutTerms";
import NextImage from "next/image";
import { useAuth } from "./AuthProvider";
import {
  apiFetch,
  formatBillingInterval,
  formatCurrencyAmount,
  type ProPlanDetails,
  type ProPlanResponse,
} from "@/lib/api";
import { validatePackSettings, type PackSettings } from "@/lib/imagePack";
import { ensureRazorpayScript, launchRazorpayCheckout } from "@/lib/razorpay";

type Workspace = {
  id: string;
  name: string;
  role: string;
  pro: boolean;
  hasSubscription?: boolean;
  status: string;
  current_end: number;
  cancel_scheduled: number;
};

type Asset = {
  id: string;
  name: string;
  kind: string;
  data: PackSettings & { logo?: string };
};

type Person = {
  id: string;
  name?: string;
  email: string;
  role?: string;
};

const btn =
  "inline-block max-w-full whitespace-normal text-center rounded-full border border-[#B3AFA4] bg-[#FAF9F6] px-4 py-2 text-sm cursor-pointer hover:border-[#614035] hover:bg-[#F2ECE0] active:bg-[#DDD0BF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#614035] aria-pressed:bg-[#614035] aria-pressed:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#FAF9F6]";
const field = "w-full rounded-xl border border-[#B3AFA4] bg-[#FAF9F6] p-3";

export function ProWorkspace({
  settings,
  onApply,
  onLogo,
}: {
  settings?: PackSettings;
  onApply?: (v: PackSettings) => void;
  onLogo?: (v: string) => void;
}) {
  const auth = useAuth();
  const [spaces, setSpaces] = useState<Workspace[]>([]);
  const [id, setId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [plan, setPlan] = useState<ProPlanDetails | null>(null);
  const [seats, setSeats] = useState(5);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [members, setMembers] = useState<Person[]>([]);
  const [invites, setInvites] = useState<Person[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState("");
  const [logo, setLogo] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [outgoingLink, setOutgoingLink] = useState("");
  const [logoFeedback, setLogoFeedback] = useState("");
  const logoInput = useRef<HTMLInputElement>(null);

  function clearLogo() {
    setLogo("");
    setConsent(false);
    setLogoFeedback("");
    if (logoInput.current) {
      logoInput.current.value = "";
    }
  }

  const workspace = spaces.find((s) => s.id === id);

  async function refresh() {
    const d = await apiFetch<{
      enabled: boolean;
      seats?: number;
      workspaces: Workspace[];
    }>("/api/pro/workspaces");
    setEnabled(d.enabled);
    if (typeof d.seats === "number") setSeats(d.seats);
    setSpaces(d.workspaces);
    setId((old) =>
      d.workspaces.some((w) => w.id === old) ? old : d.workspaces[0]?.id || ""
    );
  }

  useEffect(() => {
    let active = true;
    void apiFetch<ProPlanResponse>("/api/pro/plan")
      .then((d) => {
        if (!active) return;
        setEnabled((prev) => prev || d.enabled);
        if (typeof d.seats === "number") setSeats(d.seats);
        setPlan(d.plan);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!auth.authenticated) return;
    void apiFetch<{
      enabled: boolean;
      seats?: number;
      workspaces: Workspace[];
    }>("/api/pro/workspaces")
      .then((d) => {
        setSpaces(d.workspaces);
        setEnabled(d.enabled);
        if (typeof d.seats === "number") setSeats(d.seats);
        setId(d.workspaces[0]?.id || "");
      })
      .catch((e) => setError(e.message));
  }, [auth.authenticated]);

  useEffect(() => {
    let active = true;
    if (!id || !auth.authenticated) return;

    void apiFetch<{ members: Person[]; invites: Person[] }>(
      `/api/pro/${id}/members`
    )
      .then((d) => {
        if (active) {
          setMembers(d.members);
          setInvites(d.invites);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });

    if (workspace?.pro) {
      void apiFetch<{ assets: Asset[] }>(`/api/pro/${id}/assets`)
        .then((d) => {
          if (active) setAssets(d.assets);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }

    return () => {
      active = false;
    };
  }, [id, auth.authenticated, workspace?.pro]);

  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    await refresh();
    if (!id) return;
    const d = await apiFetch<{ members: Person[]; invites: Person[] }>(
      `/api/pro/${id}/members`
    );
    setMembers(d.members);
    setInvites(d.invites);
    if (workspace?.pro) {
      setAssets(
        (await apiFetch<{ assets: Asset[] }>(`/api/pro/${id}/assets`)).assets
      );
    }
  }

  const post = (path: string, body?: unknown) =>
    apiFetch(`/api/pro/${path}`, { method: "POST", body });

  async function checkout() {
    await act(async () => {
      await ensureRazorpayScript();
      const d = (await post(`${id}/checkout`)) as {
        key: string;
        subscriptionId: string;
      };
      launchRazorpayCheckout(
        {
          key: d.key,
          subscription_id: d.subscriptionId,
          name: "ToolNest Pro",
          description: plan
            ? `${plan.name} · ${formatCurrencyAmount(plan.amount, plan.currency)} / ${formatBillingInterval(plan.period, plan.interval)}`
            : "Pro Workspace subscription",
          prefill: auth.user
            ? { name: auth.user.name, email: auth.user.email }
            : undefined,
          theme: { color: "#614035" },
          modal: {
            ondismiss: () =>
              setStatus("Checkout closed before completing payment."),
          },
          handler: (response: unknown) => {
            void act(async () => {
              await post(`${id}/verify`, response);
              await refresh();
              setStatus(
                "Payment verified. Pro activates when the billing cycle is active."
              );
            });
          },
        },
        (msg) => setError(msg)
      );
    });
  }

  async function orderCheckout() {
    await act(async () => {
      await ensureRazorpayScript();
      const d = (await post(`${id}/order-checkout`)) as {
        key: string;
        orderId: string;
        amount: number;
        currency: string;
      };
      launchRazorpayCheckout(
        {
          key: d.key,
          order_id: d.orderId,
          amount: d.amount,
          currency: d.currency,
          name: "ToolNest Pro",
          description: plan
            ? `${plan.name} pass (${formatCurrencyAmount(d.amount, d.currency)})`
            : "30-day Pro Workspace pass",
          prefill: auth.user
            ? { name: auth.user.name, email: auth.user.email }
            : undefined,
          method: { upi: true, netbanking: true, card: true, wallet: true },
          theme: { color: "#614035" },
          modal: {
            ondismiss: () =>
              setStatus("Checkout closed before completing payment."),
          },
          handler: (response: unknown) => {
            void act(async () => {
              await post(`${id}/verify-order`, response);
              await refresh();
              setStatus("Payment verified. Pro Workspace is now active.");
            });
          },
        },
        (msg) => setError(msg)
      );
    });
  }

  async function prepareLogo(file?: File) {
    if (!file) return;
    setLogo("");
    setConsent(false);
    setLogoFeedback(`Preparing ${file.name}…`);
    await act(async () => {
      const url = URL.createObjectURL(file);
      const canvas = document.createElement("canvas");
      try {
        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
          throw new Error("Choose a PNG, JPEG or WebP logo.");
        }
        const image = new Image();
        image.src = url;
        await image.decode();
        const context = canvas.getContext("2d");
        if (!context) {
          throw new Error("This browser could not prepare the logo.");
        }
        const longestSide = Math.max(image.naturalWidth, image.naturalHeight);
        let side = Math.min(1024, longestSide);
        // Match the stored PNG data URL budget used by the API and the image-pack renderer.
        const maxDataUrlLength = 400000;
        while (true) {
          canvas.width = Math.max(
            1,
            Math.round((image.naturalWidth * side) / longestSide)
          );
          canvas.height = Math.max(
            1,
            Math.round((image.naturalHeight * side) / longestSide)
          );
          context.imageSmoothingQuality = "high";
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const png = canvas.toDataURL("image/png");
          if (!png.startsWith("data:image/png;base64,")) {
            throw new Error("Could not convert this image to PNG.");
          }
          if (png.length <= maxDataUrlLength) {
            const filename = file.name.trim();
            const extension = filename.lastIndexOf(".");
            const suggestedName = (
              extension > 0 ? filename.slice(0, extension) : filename
            ).trim();
            setName((current) =>
              current.trim() ? current : (suggestedName || "Logo").slice(0, 60)
            );
            setLogo(png);
            setLogoFeedback(
              `${file.name} is ready (${canvas.width} × ${canvas.height} px). You can edit the asset name. Confirm sharing below to upload.`
            );
            break;
          }
          side = Math.max(
            1,
            Math.floor(side * Math.sqrt(maxDataUrlLength / png.length) * 0.95)
          );
        }
      } catch (err) {
        setLogoFeedback(
          err instanceof Error ? err.message : "Could not prepare this logo."
        );
        if (logoInput.current) {
          logoInput.current.value = "";
        }
      } finally {
        URL.revokeObjectURL(url);
        canvas.width = canvas.height = 0;
      }
    });
  }

  const priceSummary = plan
    ? `${formatCurrencyAmount(plan.amount, plan.currency)} / ${formatBillingInterval(plan.period, plan.interval)} · up to ${seats} members`
    : null;

  if (auth.loading) {
    return <p>Loading workspace…</p>;
  }

  if (!auth.authenticated) {
    const rememberInvite = () => {
      const token = new URLSearchParams(location.hash.slice(1)).get("invite");
      if (token && /^[a-f0-9]{64}$/.test(token)) sessionStorage.setItem("toolnest-invitation", token);
      else sessionStorage.removeItem("toolnest-invitation");
    };
    return (
      <div className="rounded-xl border border-[#B3AFA4] p-6">
        <h2 className="font-serif text-3xl">Pro workspace</h2>
        <p className="my-4">
          Sync recipes and share logo kits with your team.
          {priceSummary ? ` Plan: ${priceSummary}.` : ""}
        </p>
        <Link href="/login?next=%2Fpro" onClick={rememberInvite} className={btn}>
          Sign in
        </Link>
      </div>
    );
  }

  const canCancelSubscription =
    workspace?.hasSubscription &&
    !["none", "cancelled", "completed", "expired"].includes(workspace.status);

  return (
    <section className="min-w-0 [overflow-wrap:anywhere] space-y-5 rounded-2xl border border-[#B3AFA4] bg-[#F4F4EF] p-4 sm:p-6">
      <h2 className="font-serif text-3xl">Pro workspace</h2>
      <p>Reuse image export settings and logos across your team’s image packs.</p>

      <details>
        <summary className="w-fit cursor-pointer rounded font-medium underline underline-offset-4 hover:text-[#614035] focus-visible:outline-2">
          How to use your workspace
        </summary>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            In{" "}
            <Link href="/tools/image-pack" className="underline">
              Batch Image Pack
            </Link>
            , owners can choose export settings, name the recipe and save it to
            the Pro workspace.
          </li>
          <li>
            Owners can name and upload a logo, then invite teammates by sharing
            an invitation link. Sign in with the invited email to accept it.
          </li>
          <li>
            In the studio, members can select the workspace, apply a shared
            recipe or logo, and generate an image pack.
          </li>
          <li>
            Owners can check the pass expiry, manage subscription renewal,
            revoke unused invites and remove members.
          </li>
        </ul>
      </details>

      <fieldset disabled={busy} className="min-w-0 space-y-5">
        {!spaces.some((s) => s.role === "owner") && (
          <button
            className={btn}
            onClick={() =>
              act(async () => {
                await post("workspaces");
                await refresh();
              })
            }
          >
            Create my workspace
          </button>
        )}

        <div className="flex flex-wrap gap-2">
          {spaces.map((s) => (
            <button
              key={s.id}
              className={btn}
              aria-pressed={s.id === id}
              onClick={() => {
                if (s.id === id) return;
                clearLogo();
                setStatus("");
                setError("");
                setId(s.id);
                setAssets([]);
                setMembers([]);
                setInvites([]);
                setOutgoingLink("");
                setInvite("");
              }}
            >
              {s.name}
            </button>
          ))}
        </div>

        {workspace && (
          <>
            <div className="space-y-3 rounded-xl bg-[#FAF9F6] p-4">
              <p>
                {workspace.pro ? "Pro active" : "Free workspace"} ·{" "}
                {workspace.role} · Billing: {workspace.status}
              </p>
              {priceSummary && (
                <p className="text-sm text-[#57524B]">Plan: {priceSummary}</p>
              )}
              {workspace.current_end > 0 && (
                <p>
                  Current cycle ends{" "}
                  {new Date(workspace.current_end * 1000).toLocaleDateString()}
                </p>
              )}
              {workspace.cancel_scheduled > 0 && (
                <p>Cancellation requested.</p>
              )}
              {workspace.role === "owner" && !workspace.pro && (
                enabled && plan ? <CheckoutTerms plan={plan} /> : <p>Checkout is currently unavailable.</p>
              )}
              {workspace.role === "owner" && (
                <div className="flex flex-wrap gap-2">
                  <button
                    className={btn}
                    disabled={!enabled || !plan || workspace.pro}
                    onClick={orderCheckout}
                  >
                    {plan
                      ? `Pay once (${formatCurrencyAmount(plan.amount, plan.currency)} · UPI / Netbanking / Card)`
                      : "Pay once (UPI / Netbanking / Card)"}
                  </button>
                  <button
                    className={btn}
                    disabled={!enabled || !plan || workspace.pro}
                    onClick={checkout}
                  >
                    {plan
                      ? `Subscribe (${formatCurrencyAmount(plan.amount, plan.currency)}/${formatBillingInterval(plan.period, plan.interval)})`
                      : "Subscribe with Razorpay"}
                  </button>
                  <button
                    className={btn}
                    disabled={!enabled}
                    onClick={() =>
                      act(async () => {
                        await post(`${id}/sync`);
                        await refresh();
                      })
                    }
                  >
                    Refresh billing
                  </button>
                  {canCancelSubscription && (
                    <button
                      className={btn}
                      disabled={!!workspace.cancel_scheduled}
                      onClick={() => {
                        if (
                          confirm(
                            "Cancel renewal? Active access continues to the end of this cycle."
                          )
                        ) {
                          void act(async () => {
                            await post(`${id}/cancel`);
                            await refresh();
                          });
                        }
                      }}
                    >
                      Cancel subscription
                    </button>
                  )}
                </div>
              )}
            </div>

            {workspace.pro && (
              <>
                <h3 className="font-serif text-2xl">
                  Shared recipes &amp; logo kits
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {assets.map((a) => (
                    <article
                      key={a.id}
                      className="space-y-3 rounded-xl border border-[#B3AFA4] p-4"
                    >
                      <p className="break-words">
                        {a.name} · {a.kind}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {a.kind === "recipe" && onApply && (
                          <button
                            className={btn}
                            onClick={() => {
                              try {
                                onApply(validatePackSettings(a.data));
                                setStatus(
                                  "Recipe applied. Generate a new pack."
                                );
                              } catch (e) {
                                setError((e as Error).message);
                              }
                            }}
                          >
                            Apply recipe
                          </button>
                        )}
                        {a.kind === "brand" && onLogo && (
                          <button
                            className={btn}
                            onClick={() => {
                              onLogo(a.data.logo!);
                              setStatus(
                                `${a.name} selected for your next image pack.`
                              );
                            }}
                          >
                            Use logo
                          </button>
                        )}
                        {!onApply && (
                          <Link className={btn} href="/tools/image-pack">
                            Use in studio
                          </Link>
                        )}
                        {workspace.role === "owner" && (
                          <button
                            className={btn}
                            onClick={() => {
                              if (confirm(`Delete ${a.name}?`)) {
                                void act(async () => {
                                  await apiFetch(
                                    `/api/pro/${id}/assets/${a.id}`,
                                    { method: "DELETE" }
                                  );
                                  await reload();
                                });
                              }
                            }}
                          >
                            Delete asset
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>

                {!assets.length && (
                  <p>
                    No shared assets yet. Save your studio settings or a logo.
                  </p>
                )}

                {workspace.role === "owner" && (
                  <div className="space-y-3">
                    <label className="block">
                      Asset name
                      <input
                        className={`${field} mt-2`}
                        maxLength={60}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    {settings && (
                      <button
                        className={btn}
                        onClick={() =>
                          act(async () => {
                            await post(`${id}/assets`, {
                              kind: "recipe",
                              name,
                              data: settings,
                            });
                            await reload();
                            setStatus("Recipe saved across devices.");
                          })
                        }
                      >
                        Save current recipe to workspace
                      </button>
                    )}
                    <label className="block">
                      Logo file
                      <input
                        ref={logoInput}
                        className="mt-2 block w-full min-w-0 cursor-pointer text-sm file:mr-2 file:cursor-pointer file:rounded-full file:border file:border-[#B3AFA4] file:bg-[#FAF9F6] file:px-3 file:py-2 hover:file:border-[#614035] hover:file:bg-[#F2ECE0]"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => prepareLogo(e.target.files?.[0])}
                      />
                    </label>
                    {logo && (
                      <NextImage
                        unoptimized
                        src={logo}
                        alt="Selected logo preview"
                        width={72}
                        height={72}
                        className="h-18 w-18 rounded border border-[#B3AFA4] bg-white object-contain p-1"
                      />
                    )}
                    <p role="status" className="text-sm">
                      {logoFeedback}
                    </p>
                    <label className="flex gap-2">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                      />
                      Upload this logo and share it with all workspace members.
                    </label>
                    <button
                      className={btn}
                      disabled={!logo || !consent || !name.trim()}
                      onClick={() =>
                        act(async () => {
                          const uploadedName = name.trim();
                          await post(`${id}/assets`, {
                            kind: "brand",
                            name: uploadedName,
                            data: { logo },
                          });
                          clearLogo();
                          setLogoFeedback(
                            `${uploadedName} uploaded to the shared workspace.`
                          );
                          await reload();
                        })
                      }
                    >
                      Upload logo kit
                    </button>
                  </div>
                )}
              </>
            )}

            <h3 className="font-serif text-2xl">Team</h3>
            {members.map((m) => (
              <div key={m.id} className="flex flex-wrap gap-3">
                <span className="break-all">
                  {m.name} · {m.email} · {m.role}
                </span>
                {workspace.role === "owner" && m.role === "member" && (
                  <button
                    className={btn}
                    onClick={() =>
                      act(async () => {
                        await apiFetch(`/api/pro/${id}/members/${m.id}`, {
                          method: "DELETE",
                        });
                        await reload();
                      })
                    }
                  >
                    Remove member
                  </button>
                )}
              </div>
            ))}

            {workspace.role === "owner" && (
              <div className="space-y-3">
                <label className="block">
                  Invite email
                  <input
                    type="email"
                    className={`${field} mt-2`}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <button
                  className={btn}
                  disabled={!workspace.pro}
                  onClick={() =>
                    act(async () => {
                      const d = (await post(`${id}/invites`, { email })) as {
                        token: string;
                        link?: string;
                        delivery: string;
                      };
                      setOutgoingLink(
                        d.link || `${location.origin}/pro#invite=${d.token}`
                      );
                      await reload();
                      setStatus(
                        d.delivery === "submitted"
                          ? "Invitation submitted for email delivery. Valid for 7 days."
                          : d.delivery === "failed"
                            ? "Email delivery failed. Copy the link below and send it to the invitee."
                            : "Email delivery is unavailable for this address. Share the private link below with the invited person. It expires in 7 days."
                      );
                    })
                  }
                >
                  Create invitation link
                </button>
                {outgoingLink && (
                  <label className="block">
                    Link to send to your teammate
                    <input
                      readOnly
                      className={field}
                      value={outgoingLink}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                )}
                {invites.map((i) => (
                  <div key={i.id} className="flex flex-wrap gap-2">
                    <span>{i.email} · pending</span>
                    <button
                      className={btn}
                      onClick={() =>
                        act(async () => {
                          await apiFetch(`/api/pro/${id}/invites/${i.id}`, {
                            method: "DELETE",
                          });
                          await reload();
                        })
                      }
                    >
                      Revoke invite
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        <div className="space-y-3 border-t border-[#B3AFA4] pt-5">
          <label className="block">
            Invitation link or token
            <input
              className={`${field} mt-2`}
              value={invite}
              onChange={(e) => setInvite(e.target.value)}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <p className="text-sm">
            If you opened an invitation link, select Accept invitation. Otherwise, paste the link above. Use the email address that was invited.
          </p>
          <button
            className={btn}
            onClick={() =>
              act(async () => {
                const raw = invite.trim() || location.hash || sessionStorage.getItem("toolnest-invitation") || "";
                const joined = (await post("accept", {
                  token: raw.includes("invite=") ? raw.split("invite=")[1] : raw,
                })) as { workspaceId: string };
                setInvite("");
                sessionStorage.removeItem("toolnest-invitation");
                history.replaceState(null, "", location.pathname);
                await refresh();
                setId(joined.workspaceId);
                setStatus("Joined workspace.");
              })
            }
          >
            Accept invitation
          </button>
        </div>
      </fieldset>

      {busy && <p role="status">Working…</p>}
      {status && <p role="status">{status}</p>}
      {error && (
        <p role="alert" className="text-[#9C1F12]">
          {error}
        </p>
      )}
    </section>
  );
}
