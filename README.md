# Trading Timer

Trading Timer tracks local chart candle closes with live countdowns and per-timeframe audio alerts.

## Development

Run `npm install` and `npm run dev` to start Vite. Run `npm run build` for a production build, or `npm run lint` to check the source.

## Using the dashboard

- Select the timeframes you follow and choose a sound or **None** for each.
- Leave the page open for alerts. If your browser blocks autoplay, click the page or press a key once to enable sound.
- When watched candles close together, only the largest closing timeframe's sound plays.
- Turn on **Desktop notifications** and allow the browser permission prompt to receive one system notification per close time. The title names the largest watched timeframe that closed, and the body lists the other watched timeframes that closed at the same time. Trading Timer closes scheduled notifications 30 seconds after they appear. Windows and the browser control the banner's actual on-screen duration.
- Open **Customize timeframes** in **Timeframe watchlist** to shift H3 and H4 closes in 30-minute steps from local midnight.
- Open **History** in **Upcoming closes** to review scheduled closes from the past 24 hours for the timeframes you watch.

The schedule uses your device clock and may differ from your broker's schedule. Preferences are stored in your browser.
