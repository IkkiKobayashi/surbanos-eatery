# Surbano's Eatery & Special Sisig

Website for **Surbano's Eatery** (Polangui Market / Bichara Bldg. & Polangui Night Market) and **Surbano's SISIG** (Ligao City Centro & Public Market), built with plain HTML, CSS, and JavaScript featuring original brand colours, logo, dish photos, full menu pricing, party bilao size guide, and a Messenger pre-order message copier.

## Official Facebook Pages

- **Surbano's Eatery (Polangui):** https://www.facebook.com/profile.php?id=100084415201070
- **Surbano's SISIG (Ligao City):** https://www.facebook.com/Surbanosisig

## Meta Messenger API Chat Bridge

The site includes a floating **Message us** chat widget backed by Vercel Serverless Functions (`api/webhook.js`, `api/chat/*.js`). See [META_SETUP.md](./META_SETUP.md) for connecting your Meta Developer App and Facebook Page credentials.

## Local Preview & Tests

```bash
node serve.mjs
npm test
```

Then open `http://localhost:4173`.
