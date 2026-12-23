# Meta Messenger Platform API Setup Guide

This project includes a custom website-to-Facebook-Page chat bridge using Vercel Serverless Functions (`api/webhook.js`, `api/chat/status.js`, `api/chat/send.js`, `api/chat/messages.js`).

> **Note:** Meta only allows API connections to a **Facebook Page** (not a personal profile). The owner receives and replies from **Meta Business Suite / Page Inbox**, accessible from the Facebook app on their phone.

## How It Works

1. A visitor opens **Message us** on the website and sends a message.
2. `POST /api/chat/send` saves the message under a short session ID (e.g. `#a1b2`) and forwards it to the owner via the Meta Graph API Send API (`META_OWNER_PSID`).
3. When the owner replies to the Page in Messenger / Meta Business Suite:
   - Prefix with `#a1b2` (for example: `#a1b2 Ready in 20 mins!`) to reply to a specific visitor.
   - Or send a plain reply to route to the most recent active visitor chat.
4. Meta calls `POST /api/webhook`, our backend verifies `X-Hub-Signature-256`, stores the reply, and the visitor's website chat bubble displays it automatically (4-second polling).

## Step 1: Create a Meta Developer App

1. Go to https://developers.facebook.com/apps/ and click **Create App**.
2. Choose **Other** → **Business** app type.
3. Add the **Messenger** product to the app.
4. Under **App Settings → Basic**, copy the **App Secret** (`META_APP_SECRET`).

## Step 2: Connect the Facebook Page(s)

1. In **Messenger → Settings → Access Tokens**, click **Add or Remove Pages** and connect:
   - **Surbano's Eatery** (Polangui — Page ID `111297711674061`)
   - *(Optional)* **Surbano's SISIG** (Ligao — Page ID `100927221764330`)
2. Click **Generate Token** for the Page (`META_PAGE_ACCESS_TOKEN`, and optionally `META_PAGE_ACCESS_TOKEN_LIGAO`).

## Step 3: Set Vercel Environment Variables

In **Vercel Dashboard → surbanos-eatery → Settings → Environment Variables**, add:

| Variable | Value |
| :--- | :--- |
| `META_VERIFY_TOKEN` | Any random secret string you invent |
| `META_APP_SECRET` | App Secret from Step 1 |
| `META_PAGE_ACCESS_TOKEN` | Page Access Token from Step 2 (Polangui / default) |
| `META_PAGE_ACCESS_TOKEN_LIGAO` | *(Optional)* Page Access Token for Ligao (`@Surbanosisig`) |
| `META_OWNER_PSID` | Owner's Page-Scoped ID (see Step 5 below) |
| `META_OWNER_PSID_LIGAO` | *(Optional)* Owner's PSID for the Ligao page |
| `UPSTASH_REDIS_REST_URL` | *(Recommended)* Upstash Redis REST URL for persistent chat sessions |
| `UPSTASH_REDIS_REST_TOKEN` | *(Recommended)* Upstash Redis REST token |

Redeploy after adding environment variables.

## Step 4: Configure the Meta Webhook

1. In **Messenger → Settings → Webhooks**, click **Add Callback URL**.
2. **Callback URL:** `https://surbanos-eatery.vercel.app/api/webhook`
3. **Verify Token:** the exact `META_VERIFY_TOKEN` you set on Vercel.
4. Subscribe the connected Page(s) to **`messages`** and **`message_echoes`**.

## Step 5: Capture the Owner's PSID (`META_OWNER_PSID`)

1. Have the owner open Messenger and send one short message (e.g., `"hi"`) to the **Surbano's Eatery** Facebook Page.
2. In **Vercel → Deployments → Logs**, copy the numeric ID logged as:
   `[webhook] Candidate PSID on polangui: <PSID>`
3. Add that number as `META_OWNER_PSID` in Vercel Environment Variables and redeploy.

## Step 6: Going Public (Meta App Review)

- In **Development Mode**, only admins/developers/testers added to the Meta App can receive API messages.
- Before public customers can chat reliably, complete **Business Verification** and request **`pages_messaging`** in **App Review → Permissions and Features**, then switch the app to **Live Mode**.

## Recommended: Persistent Storage

Without Redis, Vercel serverless functions use in-memory storage (good for local testing, but messages may reset on cold starts or separate instances). Attaching a free **Upstash Redis** database from the Vercel Marketplace sets `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` automatically with zero code changes.
