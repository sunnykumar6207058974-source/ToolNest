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
