# Demo video script (2:30)

Screen recordings for scenes 1 to 4 are made with `npm run capture -- --clips` and saved outside the repo, in `../staysafe-demo-clips/`. Scene 5 is recorded by hand on a phone or Telegram Desktop.

Voice-over is spoken to the viewer. Keep it calm and slow; every line fits in its time slot at a normal pace.

---

## Scene 1: Home page (0:00 to 0:15)

**Clip:** `01-home-intro.mp4`

**On screen:** check.wkalidev.com loads. The placeholder types example text, then the page scrolls down to "What we check" and back up.

**Click:** nothing yet.

**Voice-over:**
> Before you buy a new Solana token, paste its mint address here. In a few seconds you see what its creator can still do to you, and how much real money is behind it.

---

## Scene 2: Wrapped SOL (0:15 to 0:40)

**Clip:** `02-wrapped-sol.mp4`

**On screen:** the Wrapped SOL mint is typed into the field, then Check. The verdict "No major red flags found" appears. Scroll through Signals ("None of our checks fired") and Raw facts.

**Click:** the input field, then **Check**.

**Voice-over:**
> Start with a token you know. Wrapped SOL: no one can mint more, no one can freeze it, and the pools are deep and old. Nothing fires. Notice the wording though: no major red flags, not "safe". This is a check, not an audit.

---

## Scene 3: USDC and the spam pools (0:40 to 1:15)

**Clip:** `03-usdc.mp4`

**On screen:** the USDC mint is typed, then Check. The verdict appears, with two info signals naming Circle, then the "pool ignored" signal. Pause on Raw facts: liquidity in the hundreds of millions.

**Click:** the input field, then **Check**. Hold on the "pool ignored" row for two seconds.

**Voice-over:**
> USDC is where the market data gets tricky. Early on, this check showed fifty-six billion dollars of liquidity. Nineteen of the top twenty pools were spam: pairs with a fake-priced token, claiming billions with almost no trading. Leave them out and you get about three hundred million, which matches GeckoTerminal. Circle keeps mint and freeze powers on purpose, so those show as information, with the issuer named, not as a rug warning.

---

## Scene 4: Fresh pool (1:15 to 1:40)

**Clip:** `04-fresh-pool.mp4`

**On screen:** the **Fresh pool** chip is clicked. A token from a pool created minutes ago is checked. The verdict is usually Caution or High risk: low liquidity, a pool less than a day old, a few accounts holding most of the supply.

**Click:** **Fresh pool**.

**Voice-over:**
> Now the kind of token people actually get hurt on. The Fresh pool button picks one from a pool created a few minutes ago. Thin liquidity, no history, and a handful of accounts holding most of the supply. Each signal says what it means for you, in plain words.

---

## Scene 5: Telegram bot (1:40 to 2:20)

**Clip:** record by hand in a chat with @wkalidev_tokencheck_bot.

**On screen and clicks:**
1. Paste the BONK mint (`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`) and send it. The report arrives: verdict, top signals, key facts, a link to the full report.
2. A second message arrives: "What this means", marked as written by AI.
3. Long-press the report, choose **Reply**, and send: `why does revoked freeze authority matter?` The answer is about this token, marked as written by AI.

**Voice-over:**
> The same check lives in Telegram, where most of these tokens get shared. Paste an address and you get the report, then a short explanation of what it means. Reply to ask a question, and the answer is about that token. The AI never decides the verdict, never says "safe" and never quotes a number: if it tries, its answer is thrown away and a written explanation is used instead.

---

## Scene 6: Closing (2:20 to 2:30)

**On screen:** a still card with the two links and "Data by Coingecko API".

```
check.wkalidev.com
t.me/wkalidev_tokencheck_bot
Data by Coingecko API
```

**Voice-over:**
> Read-only, no wallet, ever. Check before you buy: check.wkalidev.com, or the bot on Telegram.
