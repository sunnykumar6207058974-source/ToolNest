import test from "node:test";
import assert from "node:assert/strict";
import {deliverInvite} from "../routes/inviteDelivery.js";

test("invite delivery uses the configured app link and distinguishes manual delivery and provider errors", async () => {
  const env = { PUBLIC_APP_URL:"https://toolnest.example", RESEND_API_KEY:"test", INVITE_FROM_EMAIL:"team@example.test" };
  const mail = async (_url, options) => {
    const message = JSON.parse(options.body);
    assert.deepEqual(message.to, ["member@example.test"]);
    assert.match(message.text, /https:\/\/toolnest.example\/pro#invite=example/);
    return {ok:true};
  };
  assert.equal((await deliverInvite("member@example.test","example",env,mail)).delivery,"submitted");
  assert.equal((await deliverInvite("member@example.test","example",{},mail)).delivery,"manual");
  assert.equal((await deliverInvite("member@example.test","example",env,async()=>({ok:false}))).delivery,"failed");
});

test("test sender only delivers to its configured inbox and retains a manual link for others", async () => {
  const env = { PUBLIC_APP_URL: "https://toolnest.example", INVITE_FROM_EMAIL: "onboarding@resend.dev",
    TEST_EMAIL_RECIPIENT: "owner@example.test", RESEND_API_KEY: "stub" };
  let sent = 0;
  const mail = async () => { sent++; return { ok: true }; };
  const manual = await deliverInvite("guest@example.test", "example", env, mail);
  assert.equal(manual.delivery, "manual");
  assert.equal(manual.link, "https://toolnest.example/pro#invite=example");
  assert.equal(sent, 0);
  assert.equal((await deliverInvite("owner@example.test", "example", env, mail)).delivery, "submitted");
  assert.equal(sent, 1);
});
