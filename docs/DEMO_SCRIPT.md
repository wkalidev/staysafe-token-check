# Demo video script (2:00)

Screen recordings for scenes 1 to 4 are made with `npm run capture -- --clips` and saved outside the repo, in `../staysafe-demo-clips/`. Scene 5 is recorded by hand on a phone or Telegram Desktop.

Voice-over is spoken to the viewer. Timings below fit the recorded voice-over; each scene notes its measured voice length. Recordings run longer than their slots: trim them to fit.

| Scene | Time | Length | Voice |
| --- | --- | --- | --- |
| 1. Home page | 0:00 to 0:12 | 12s | 9.7s |
| 2. Wrapped SOL | 0:12 to 0:31 | 19s | 15.8s |
| 3. USDC and the spam pools | 0:31 to 0:57 | 26s | none, captions |
| 4. Fresh pool | 0:57 to 1:15 | 18s | 14.4s |
| 5. Telegram bot | 1:15 to 1:48 | 33s | 10.2s |
| 6. Closing | 1:48 to 2:00 | 12s | 8.2s |

---

## Scene 1: Home page (0:00 to 0:12)

**Clip:** `01-home-intro.mp4`

**On screen:** check.wkalidev.com loads. The placeholder types example text, then the page scrolls down to "What we check" and back up.

**Click:** nothing yet.

**Voice-over (9.7s):**
> Before you buy a new Solana token, paste its mint address here. In a few seconds you see what its creator can still do to you, and how much real money is behind it.

---

## Scene 2: Wrapped SOL (0:12 to 0:31)

**Clip:** `02-wrapped-sol.mp4`

**On screen:** the Wrapped SOL mint is typed into the field, then Check. The verdict "No major red flags found" appears. Scroll through Signals ("None of our checks fired") and Raw facts.

**Click:** the input field, then **Check**.

**Voice-over (15.8s):**
> Start with a token you know. Wrapped SOL: no one can mint more, no one can freeze it, and the pools are deep and old. Nothing fires. Notice the wording though: no major red flags, not "safe". This is a check, not an audit.

---

## Scene 3: USDC and the spam pools (0:31 to 0:57)

**Clip:** `03-usdc.mp4`

**On screen:** the USDC mint is typed, then Check. The verdict appears, with two info signals naming Circle, then the "pool ignored" signal. Pause on Raw facts: liquidity in the hundreds of millions.

**Click:** the input field, then **Check**. Hold on the "pool ignored" row for two seconds.

**Voice-over:** none for now.

**Captions** over the clip, in this order, about six seconds each:
1. "Early on: $56.88B of liquidity"
2. "19 of the top 20 pools were spam with fake prices"
3. "Filtered: about $300M, matching GeckoTerminal"
4. "Circle keeps mint and freeze on purpose: shown as info"

---

## Scene 4: Fresh pool (0:57 to 1:15)

**Clip:** `04-fresh-pool.mp4`

**On screen:** the **Fresh pool** chip is clicked. A token from a pool created minutes ago is checked. The verdict is usually Caution or High risk: low liquidity, a pool less than a day old, a few accounts holding most of the supply.

**Click:** **Fresh pool**.

**Voice-over (14.4s):**
> Now the kind of token where a lot of rugs start. The Fresh pool button picks one from a pool created a few minutes ago. Thin liquidity, no history, and a handful of accounts holding most of the supply. Each signal says what it means for you, in plain words.

---

## Scene 5: Telegram bot (1:15 to 1:48)

**Clip:** record by hand in a chat with @wkalidev_tokencheck_bot.

**On screen and clicks:**
1. Paste the BONK mint (`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`) and send it. The report arrives: verdict, top signals, key facts, a link to the full report.
2. A second message arrives: "What this means", marked as written by AI.
3. Long-press the report, choose **Reply**, and send: `why does revoked freeze authority matter?` The answer is about this token, marked as written by AI.

**Voice-over (10.2s),** spread over the three steps, with pauses while the messages arrive:
> In Telegram, paste an address for the report and a short AI explanation. Reply to ask about that token. The AI never decides the verdict, and never says safe.

---

## Scene 6: Closing (1:48 to 2:00)

**On screen:** a still card with the two links and "Data by Coingecko API".

```
check.wkalidev.com
t.me/wkalidev_tokencheck_bot
Data by Coingecko API
```

**Voice-over (8.2s):**
> Read-only, no wallet, ever. Check before you buy: check.wkalidev.com, or the bot on Telegram.
