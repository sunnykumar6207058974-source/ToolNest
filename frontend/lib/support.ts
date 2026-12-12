export const supportEmail = "sunnykumar6207058974@gmail.com";

export const helpPages = {
  about: {
    label: "About",
    title: "About ToolNest",
    intro: "Make PDFs, prepare photos for forms and reuse your team’s export settings in one place.",
    sections: [
      ["For occasional tasks", "Use the tools as a guest to process files in your browser. Preview your result and download it before leaving the page."],
      ["For repeat projects", "Sign in to keep presets, activity summaries and private files across devices. In PDF Maker, select Save to dashboard. Some other tools save results automatically while you’re signed in."],
      ["For teams", "Workspace owners manage access, billing, shared recipes and logo kits. Members can use shared assets in Image Pack Studio. Joining a team keeps your private dashboard files separate."],
    ],
  },
  terms: {
    label: "Terms",
    title: "Terms and conditions",
    intro: "These terms cover the ToolNest website, browser tools, personal accounts and shared Pro workspaces.",
    sections: [
      ["Using the service", "Use files you own or have permission to process. You keep your rights to your content. You allow ToolNest to store, display and deliver content as needed to provide the features you use. Do not upload unlawful material, interfere with service availability or attempt to access anyone else’s account."],
      ["Accounts and team access", "Use an email address you control and protect your login and invitation links. Owners choose who joins a workspace. Share a recipe or logo only if every member may use it. Contact support if you believe someone else has accessed your account."],
      ["Files and limits", "Check each export for quality and keep a separate copy of important files. File size, available cloud storage and browser memory can limit operations. Private files support up to 100 MB each, subject to available storage."],
      ["Pro and billing", "Check pricing, currency, duration and renewal details at checkout. A one-time pass expires without renewal. A subscription renews until cancelled or its scheduled payments end. During Test Mode, payments are simulated and no money is collected."],
      ["Help and changes", "If an export or account feature fails, contact support with the steps that led to the issue. We publish changes to these terms here. These terms do not limit rights you have under applicable law."],
    ],
  },
  "refund-policy": {
    label: "Refunds & cancellation",
    title: "Refund and cancellation policy",
    intro: "Razorpay checkout is currently in Test Mode. Simulated transactions do not transfer money or require a refund.",
    sections: [
      ["One-time access", "A one-time Pro pass lasts for the period shown at checkout and does not renew. There is no recurring payment to cancel."],
      ["Cancel a subscription", "Sign in as the workspace owner, open Pro and select the correct workspace. Choose the cancellation option and refresh billing to check the scheduled end date. You can use Pro through the end of the current cycle. If the control is unavailable, contact support."],
      ["Report a billing issue", "If you see a real debit, duplicate charge or missing access, email support with the payment or order ID, date and amount. We will check the transaction with the payment provider and reply by email. Never send your full card number, OTP or UPI PIN."],
      ["Refund requests", "Contact support to request a review. Any approved refund goes back to the original payment method. Your bank or payment provider determines when it appears. Digital access does not involve a physical return."],
    ],
  },
  "shipping-policy": {
    label: "Delivery",
    title: "Shipping and digital delivery",
    intro: "ToolNest delivers files and workspace access online. There are no parcels, shipping charges or delivery addresses.",
    sections: [
      ["Downloads", "After processing, check the preview and choose Download. Processing time depends on your device and file size. Wait for the save confirmation before closing the tab if you want a cloud copy."],
      ["Workspace access", "ToolNest activates Pro for the selected workspace once the server verifies payment. A pending or failed payment does not unlock access. Test Mode simulates this process."],
      ["Missing access or files", "Check the signed-in account and selected workspace, then refresh billing or reload the dashboard. Contact support with the time and the relevant reference if you still need help. Do not pay again while a previous attempt is pending."],
    ],
  },
  contact: {
    label: "Contact",
    title: "Contact ToolNest",
    intro: "Email ToolNest support for help with your account, payments, team access or personal data.",
    sections: [
      ["What to include", "Tell us which tool you used, what happened, the approximate time and your browser. Include a payment reference for billing enquiries. Crop private information out of screenshots."],
      ["Privacy and account requests", "Write from your account email to request access, corrections or deletion. We may need to confirm ownership before acting. You can remove individual private files from the dashboard yourself."],
      ["Keep your information safe", "Never email passwords, one-time codes, private links, identity documents or payment credentials. We can start investigating without a copy of your original file."],
    ],
  },
  support: {
    label: "Support",
    title: "How can we help?",
    intro: "Find answers to common ToolNest questions or email us for help.",
    sections: [
      ["I can’t sign in", "Choose Forgot password on the login page. Open the most recent email within 30 minutes. If email delivery is limited or the message is missing, check spam and contact support. We cannot retrieve your password."],
      ["Where is my verification email?", "Open Dashboard and choose Send verification link. Sign in with the same email, open the latest link and confirm within 24 hours. Email delivery is restricted during testing."],
      ["How do I join a team?", "Open the private link from the owner, sign in or create an account with the invited address and select Accept invitation. An invitation works once and expires after seven days. Ask the owner for a new link if necessary."],
      ["I can’t find my file", "Use the same account and check Dashboard → My private files. Guest exports stay on your device. For PDF Maker choose Save to dashboard. If an upload fails, download a local copy, check the 100 MB limit and retry."],
      ["My payment is pending", "Open the correct Pro workspace and select Refresh billing. Test Mode simulates payments. For unexpected debits or missing access, contact us with the order ID and date."],
    ],
  },
  cookies: {
    label: "Cookies",
    title: "Cookies and browser storage",
    intro: "ToolNest uses browser storage for sign-in, request protection and the settings you choose to keep on this device.",
    sections: [
      ["Session and security cookies", "A session cookie keeps you signed in. A separate security cookie helps validate changes you request. Blocking these cookies may prevent login and saving."],
      ["Local settings", "Image Pack Studio can remember recipes in this browser. An invitation can be held in the current tab while you sign in. Clearing site data removes local settings and may sign you out. Download important work first."],
      ["Third-party services", "Razorpay may use its own browser storage when you open checkout. You can manage cookies in your browser settings. Clearing cookies does not delete files saved to your account."],
    ],
  },
} as const;

export type HelpPage = keyof typeof helpPages;
