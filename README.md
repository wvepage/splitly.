This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Receipt scanning with Gemini

The receipt scan flow sends a selected image to Gemini only after the user
reviews the preview and chooses **Lanjutkan**. Gemini first transcribes the
visible receipt text, then classifies products, fees, discounts, transaction
details, and totals using structured JSON. Uncertain item and fee fields are
marked for review in the existing manual form. Discounts are shown separately
because the bill model does not currently represent them as a separate charge.
Configure the API key on the server in `.env.local`:

```env
GEMINI_API_KEY=your-gemini-api-key
# Optional; defaults to gemini-helium
GEMINI_MODEL=gemini-helium
```

Restart the development server after changing environment variables. Supported
image types are JPEG, PNG, and WebP, up to 10 MB.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
