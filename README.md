
# AgShield – Climate Risk Scoring for Crops

AgShield is a data-driven climate intelligence tool designed for farmers to monitor and mitigate crop risks based on real-time environmental data.

## Features
- **Weather Analysis**: Fetches 30 days of historical data and 7 days of forecast from Open-Meteo.
- **NDVI Modeling**: Integrates vegetation vigor indices into risk profiles.
- **Crop Multipliers**: Adjusts sensitivity for Corn, Wheat, Tomato, and Soybeans.
- **AI Explanation**: Generates actionable insights using Gemini Pro.

## Tech Stack
- **Frontend**: React, TypeScript, Tailwind CSS, Lucide Icons, Recharts.
- **Backend Logic**: Modularized service layer (RiskEngine).
- **Data**: Open-Meteo API.

## How to Run
1. Ensure `API_KEY` is set in your environment if you want Gemini-powered insights.
2. The frontend is a standard React SPA.
3. The "backend" logic resides in `services/riskEngine.ts`, making it easy to port to a standalone Node/Express or FastAPI server if needed for a production deployment.

## Extending with Sentinel Hub (NDVI)
To replace the mock NDVI values with real satellite data:
1. Create a `sentinelService.ts`.
2. Implement OAuth2 flow to get an access token.
3. Use the `Statistical API` with a `evalscript` calculating `(B08 - B04) / (B08 + B04)`.
4. Fetch the mean NDVI for the user's provided coordinates.
5. Update `calculateRisk` in `services/riskEngine.ts` to await this value.

## License
MIT - Hackathon Prototype
