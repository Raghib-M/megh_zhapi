# মেঘঝাঁপি — ফ্রি হোস্টিং গাইড (GitHub + Cloudflare Pages + Backblaze B2)

কোনো ডুয়াল কারেন্সি কার্ড ছাড়াই **১০০% ফ্রিতে** আপনার ব্যক্তিগত ক্লাউড ওয়েবসাইটটি চালু করার সহজ ধাপসমূহ:

---

## ধাপ ১: Backblaze B2 ফ্রি অ্যাকাউন্ট ও ১০ জিবি বাকেট (কার্ড লাগবে না)

1. যান: **https://www.backblaze.com/cloud-storage**
2. **Start Free** / **Get Started Free** ক্লিক করে ইমেইল ও পাসওয়ার্ড দিয়ে অ্যাকাউন্ট খুলুন। (কার্ড চাইবে না — প্রথম **১০ জিবি ফ্রি**।)
3. ড্যাশবোর্ডে বাম পাশ থেকে **Buckets** → **Create a Bucket**:
   - **Bucket Unique Name:** যেমন `meghjhanpi-vault-123` (ছোট হাতের অক্ষর, সংখ্যা ও `-`)
   - **Files in Bucket are:** **Private** সিলেক্ট করুন *(খুব গুরুত্বপূর্ণ — Private থাকলে কার্ড লাগে না এবং ফাইল নিরাপদ থাকে)*
   - **Create a Bucket** চাপুন।
4. বাকেটের পাশে লেখা **Endpoint** কপি করে রাখুন। দেখতে এমন হবে:
   `s3.us-west-004.backblazeb2.com`
   *(এটি আপনার `B2_ENDPOINT`)*
5. বাম পাশ থেকে **Application Keys** → **Add a New Application Key**:
   - **Name of Key:** `meghjhanpi`
   - **Allow access to Bucket(s):** আপনার তৈরি করা বাকেটটি বেছে নিন
   - **Type of Access:** **Read and Write**
   - **Create New Key** চাপুন।
6. সাথে সাথে স্ক্রিনে দেখানো ২টি মান কপি করে নিরাপদ জায়গায় (যেমন Notepad) রাখুন — পেজ রিলোড করলে `applicationKey` আর দেখা যাবে না:
   - `keyID` → এটি আপনার **`B2_KEY_ID`**
   - `applicationKey` → এটি আপনার **`B2_APPLICATION_KEY`**
   - বাকেটের নাম → এটি আপনার **`B2_BUCKET_NAME`**
   - Endpoint → এটি আপনার **`B2_ENDPOINT`**

---

## ধাপ ২: কোড GitHub-এ পাঠান

1. AI Studio চ্যাটে দেখানো **GitHub** বাটনে ক্লিক করুন (অথবা টপ বার থেকে GitHub আইকন)।
2. আপনার GitHub অ্যাকাউন্ট কানেক্ট করে একটি নতুন **Private** রিপোজিটরি তৈরি করুন (যেমন `meghjhanpi`) এবং কোড Push করুন।

---

## ধাপ ৩: Cloudflare Pages-এ ফ্রি হোস্ট করুন (কার্ড লাগবে না)

1. যান: **https://dash.cloudflare.com** → ইমেইল দিয়ে ফ্রি অ্যাকাউন্ট খুলুন (কার্ড লাগবে না)।
2. বাম পাশ থেকে **Workers & Pages** → **Create** → **Pages** ট্যাব → **Connect to Git**।
3. আপনার GitHub কানেক্ট করে `meghjhanpi` রিপোজিটরি সিলেক্ট করুন → **Begin setup**।
4. নিচের সেটিংস দিন:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
5. **Save and Deploy** চাপুন (প্রথমবার ২–৩ মিনিট লাগবে)।

---

## ধাপ ৪: Backblaze B2-এর ৪টি মান Cloudflare-এ বসান

1. Cloudflare Pages-এ আপনার প্রোজেক্টটি খুলে যান: **Settings** → **Variables and Secrets** → **Add**।
2. নিচের ৪টি নাম হুবহু বড় হাতের অক্ষরে যোগ করুন (**Production** এবং চাইলে **Preview** উভয়েই):

| Name | Value (আপনার Backblaze B2 থেকে পাওয়া) | Type |
|---|---|---|
| `B2_KEY_ID` | আপনার `keyID` | Secret |
| `B2_APPLICATION_KEY` | আপনার `applicationKey` | Secret |
| `B2_BUCKET_NAME` | আপনার বাকেটের নাম | Plaintext / Secret |
| `B2_ENDPOINT` | যেমন `s3.us-west-004.backblazeb2.com` | Plaintext |

3. **Save** চাপার পর **Deployments** ট্যাবে গিয়ে সর্বশেষ ডিপ্লয়ের পাশের **⋮** → **Retry deployment** চাপুন।

---

## ধাপ ৫: ব্যবহার শুরু করুন!

- Cloudflare আপনাকে একটি স্থায়ী ফ্রি লিংক দেবে, যেমন: `https://meghjhanpi.pages.dev`
- লিংকটি খুলে **৪ সংখ্যার পিন `8815`** দিয়ে লগইন করুন।
- **Settings** → **স্টোরেজ সারসংক্ষেপ**-এ দেখবেন: **Backblaze B2 ক্লাউড (স্থায়ী ও নিরাপদ)**!
- সাথে সাথে **Settings** → **সিকিউরিটি পিন পরিবর্তন** থেকে নিজের গোপন পিন সেট করে নিন।
- ফোনে ব্রাউজার মেনু থেকে **Add to Home Screen / Install** চাপলে অ্যাপের মতোই ব্যবহার করতে পারবেন!
