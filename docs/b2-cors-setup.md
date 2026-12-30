# Backblaze B2 CORS Setup for Direct Multipart Uploads

মেঘঝাঁপি (MeghJhanpi) uploads files >= 5 MB directly from the browser to Backblaze B2 using short-lived AWS SigV4 **presigned URLs**. Your `B2_APPLICATION_KEY` never leaves the server/Cloudflare Pages Functions.

For the browser to `PUT` multipart chunks directly to B2 and read the returned `ETag` header, add the CORS rule in `docs/b2-cors.json` to your B2 bucket.

## Option 1: Using the Backblaze B2 CLI

```bash
b2 bucket update --cors-rules "$(cat docs/b2-cors.json)" <YOUR_BUCKET_NAME> allPrivate
```

## Option 2: Using the Backblaze Web Console

1. Go to **Buckets** -> select your bucket -> **CORS Rules**.
2. Choose **Share everything in this bucket with this one origin**, or paste the custom rule JSON from `docs/b2-cors.json`.
3. Replace `allowedOrigins` with your production domain (e.g. `https://megh-zhapi.pages.dev`) and any preview/local origin you use.
4. Ensure `exposeHeaders` includes **`ETag`** (required to finalize multipart uploads).
5. Save the CORS rules.
